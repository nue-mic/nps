package payment

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// WxpayProvider 实现微信支付 v3「Native 下单」+ 回调验签与 AES-256-GCM 解密。
type WxpayProvider struct{}

func (WxpayProvider) Name() string { return "wxpay" }

var wxHTTP = &http.Client{Timeout: 15 * time.Second}

func wxNonce() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (WxpayProvider) Create(cfg Config, in CreateInput) (*CreateResult, error) {
	mchid := cfg.extra("wxpay_mchid")
	appid := cfg.extra("wxpay_appid")
	serial := cfg.extra("wxpay_serial_no")
	priv := cfg.extra("wxpay_private_key")
	if mchid == "" || appid == "" || serial == "" || priv == "" {
		return nil, fmt.Errorf("wxpay not configured (wxpay_mchid/appid/serial_no/private_key required)")
	}
	bodyMap := map[string]any{
		"appid":        appid,
		"mchid":        mchid,
		"description":  in.Name,
		"out_trade_no": in.OutTradeNo,
		"notify_url":   in.NotifyURL,
		"amount":       map[string]any{"total": in.AmountCents, "currency": "CNY"},
	}
	body, _ := json.Marshal(bodyMap)
	const urlPath = "/v3/pay/transactions/native"
	ts := strconv.FormatInt(time.Now().Unix(), 10)
	nonce := wxNonce()
	message := "POST\n" + urlPath + "\n" + ts + "\n" + nonce + "\n" + string(body) + "\n"
	sign, err := rsa2Sign(priv, message)
	if err != nil {
		return nil, fmt.Errorf("wxpay sign: %w", err)
	}
	auth := fmt.Sprintf(`WECHATPAY2-SHA256-RSA2048 mchid="%s",nonce_str="%s",signature="%s",timestamp="%s",serial_no="%s"`,
		mchid, nonce, sign, ts, serial)

	req, _ := http.NewRequest(http.MethodPost, "https://api.mch.weixin.qq.com"+urlPath, strings.NewReader(string(body)))
	req.Header.Set("Authorization", auth)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	resp, err := wxHTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("wxpay request: %w", err)
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("wxpay error %d: %s", resp.StatusCode, string(respBody))
	}
	var out struct {
		CodeURL string `json:"code_url"`
	}
	if err := json.Unmarshal(respBody, &out); err != nil || out.CodeURL == "" {
		return nil, fmt.Errorf("wxpay response parse error")
	}
	return &CreateResult{Method: "qrcode", QRCode: out.CodeURL, PayURL: out.CodeURL, Channel: "wxpay"}, nil
}

// VerifyCallback 验证 v3 回调签名并解密 resource。
func (WxpayProvider) VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error) {
	apiv3 := cfg.extra("wxpay_apiv3_key")
	platformPub := cfg.extra("wxpay_platform_public_key")
	if apiv3 == "" {
		return &CallbackResult{Success: false}, fmt.Errorf("wxpay_apiv3_key not configured")
	}
	// 签名校验（有平台公钥时）：timestamp\nnonce\nbody\n
	if platformPub != "" {
		ts := cb.header("Wechatpay-Timestamp")
		nonce := cb.header("Wechatpay-Nonce")
		sig := cb.header("Wechatpay-Signature")
		message := ts + "\n" + nonce + "\n" + string(cb.RawBody) + "\n"
		if err := rsa2Verify(platformPub, message, sig); err != nil {
			return &CallbackResult{Success: false}, fmt.Errorf("wxpay sign verify: %w", err)
		}
	}
	var notify struct {
		Resource struct {
			Ciphertext     string `json:"ciphertext"`
			Nonce          string `json:"nonce"`
			AssociatedData string `json:"associated_data"`
		} `json:"resource"`
	}
	if err := json.Unmarshal(cb.RawBody, &notify); err != nil {
		return &CallbackResult{Success: false}, fmt.Errorf("wxpay notify parse: %w", err)
	}
	plain, err := aesGCMDecrypt([]byte(apiv3), notify.Resource.Nonce, notify.Resource.AssociatedData, notify.Resource.Ciphertext)
	if err != nil {
		return &CallbackResult{Success: false}, fmt.Errorf("wxpay decrypt: %w", err)
	}
	var data struct {
		OutTradeNo    string `json:"out_trade_no"`
		TradeState    string `json:"trade_state"`
		TransactionID string `json:"transaction_id"`
		Amount        struct {
			Total int64 `json:"total"`
		} `json:"amount"`
	}
	if err := json.Unmarshal(plain, &data); err != nil {
		return &CallbackResult{Success: false}, fmt.Errorf("wxpay resource parse: %w", err)
	}
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(data.OutTradeNo),
		TradeNo:     strings.TrimSpace(data.TransactionID),
		AmountCents: data.Amount.Total,
		Success:     data.TradeState == "SUCCESS",
	}, nil
}

// aesGCMDecrypt 解密微信 v3 回调 resource（AES-256-GCM）。
func aesGCMDecrypt(key []byte, nonce, associatedData, ciphertextB64 string) ([]byte, error) {
	ct, err := base64.StdEncoding.DecodeString(ciphertextB64)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return gcm.Open(nil, []byte(nonce), ct, []byte(associatedData))
}

// aesGCMEncrypt 仅供测试：加密明文为微信 v3 resource 形态。
func aesGCMEncrypt(key []byte, nonce, associatedData string, plain []byte) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	ct := gcm.Seal(nil, []byte(nonce), plain, []byte(associatedData))
	return base64.StdEncoding.EncodeToString(ct), nil
}
