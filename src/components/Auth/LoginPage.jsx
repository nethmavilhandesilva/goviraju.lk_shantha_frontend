import React, { useState } from "react";
import { signWithDeviceKey } from "../../lib/deviceKey";
import api from "../../api";
import { SHOP_NAME, SHOP_PHONE } from "../../config/shop";
import "./LoginPage.css";
import { APP_BASE } from "../../config/paths";
import { tr } from '../../i18n';

const LoginPage = () => {
  const [user_id, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showPassword2, setShowPassword2] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  React.useEffect(() => {
    const savedUserId = localStorage.getItem("remembered_user");
    if (savedUserId) {
      setUserId(savedUserId);
      setRememberMe(true);
    }
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      // Device lock: sign a one-time challenge with this computer's device key. The server only
      // checks it for accounts locked to one device; for others it is ignored.
      let device = {};
      try {
        const { data } = await api.get("/login/nonce");
        const signed = data?.nonce ? await signWithDeviceKey(`${user_id}|${data.nonce}`) : null;
        if (signed) device = { nonce: data.nonce, device_key: signed.publicKey, device_signature: signed.signature };
      } catch {
        // Older server without device lock: log in as before
      }

      const response = await api.post("/login", {
        user_id,
        password,
        password2,
        ...device,
      });

      if (response.data.token) {
        localStorage.setItem("token", response.data.token);
        
        if (response.data.user) {
          localStorage.setItem("user", JSON.stringify(response.data.user));
        }

        if (rememberMe) {
          localStorage.setItem("remembered_user", user_id);
        } else {
          localStorage.removeItem("remembered_user");
        }

        window.location.href = `${APP_BASE}/sales`;
      } else {
        setError("Invalid credentials");
      }
    } catch (err) {
      const fieldErrors = err.response?.data?.errors;
      const firstFieldError = fieldErrors ? Object.values(fieldErrors).flat()[0] : null;
      setError(firstFieldError || err.response?.data?.message || "Login failed. Please check your credentials.");
    } finally {
      setIsLoading(false);
    }
  };

  const produce = [
    { e: "🥕", top: "8%", left: "6%" },
    { e: "🍅", top: "70%", left: "4%" },
    { e: "🥬", top: "14%", left: "88%" },
    { e: "🍌", top: "78%", left: "90%" },
    { e: "🍍", top: "44%", left: "94%" },
    { e: "🥔", top: "88%", left: "40%" },
    { e: "🍊", top: "4%", left: "48%" },
    { e: "🌶️", top: "40%", left: "2%" },
  ];

  return (
    <div className="lp-root">
      {produce.map((p, i) => (
        <span key={i} className="lp-produce" style={{ top: p.top, left: p.left }} aria-hidden="true">
          {p.e}
        </span>
      ))}

      <div className="lp-card">
        {/* Brand side */}
        <div className="lp-brand">
          <div className="lp-logo">
            <div className="lp-logo-badge" aria-hidden="true">🧺</div>
            <div>
              <h1 className="lp-shop-name">{SHOP_NAME}</h1>
              <p className="lp-tagline">{tr("එළවළු හා පළතුරු තොග වෙළෙන්දෝ")}</p>
            </div>
          </div>

          <p className="lp-headline">{tr("තොග කළමනාකරණ පද්ධතිය")}<br />Vegetable &amp; Fruit Stock System</p>
          <p className="lp-sub">{tr("GRN, විකුණුම්, ගොවි ණය සහ දෛනික වාර්තා — සියල්ල එකම තැනකින්.")}</p>

          <div className="lp-stall" aria-hidden="true">
            <div className="lp-crate">
              <div className="lp-crate-items">🥕🥕🥕</div>
              <div className="lp-crate-label">{tr("කැරට්")}</div>
            </div>
            <div className="lp-crate">
              <div className="lp-crate-items">🍅🍅🍅</div>
              <div className="lp-crate-label">{tr("තක්කාලි")}</div>
            </div>
            <div className="lp-crate">
              <div className="lp-crate-items">🥬🥬🥬</div>
              <div className="lp-crate-label">{tr("ගෝවා")}</div>
            </div>
            <div className="lp-crate">
              <div className="lp-crate-items">🍌🍌🍌</div>
              <div className="lp-crate-label">{tr("කෙසෙල්")}</div>
            </div>
            <div className="lp-crate">
              <div className="lp-crate-items">🥔🥔🥔</div>
              <div className="lp-crate-label">{tr("අර්තාපල්")}</div>
            </div>
            <div className="lp-crate">
              <div className="lp-crate-items">🍍🍍🍍</div>
              <div className="lp-crate-label">{tr("අන්නාසි")}</div>
            </div>
          </div>

          <div className="lp-stats">
            <div className="lp-stat"><strong>📦</strong>{tr("තොග පාලනය")}</div>
            <div className="lp-stat"><strong>⚖️</strong>{tr("බර හා මිල")}</div>
            <div className="lp-stat"><strong>📊</strong>{tr("දෛනික වාර්තා")}</div>
          </div>

          <div className="lp-contact">
            <span aria-hidden="true">📞</span>
            <a href={`tel:${SHOP_PHONE}`}>{SHOP_PHONE}</a>
          </div>
        </div>

        {/* Form side */}
        <div className="lp-form-side">
          <div className="lp-form-head">
            <h2>{tr("පිවිසෙන්න")}</h2>
            <p>Sign in to manage today&apos;s stock and sales</p>
          </div>

          {error && (
            <div className="lp-error" role="alert">
              <span aria-hidden="true">⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-user">{tr("පරිශීලක නාමය / User ID")}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">👤</span>
                <input
                  id="lp-user"
                  type="text"
                  className="lp-input"
                  value={user_id}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="Enter your user ID"
                  autoComplete="username"
                  required
                  disabled={isLoading}
                />
              </div>
            </div>

            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-pass">{tr("මුරපදය / Password")}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">🔒</span>
                <input
                  id="lp-pass"
                  type={showPassword ? "text" : "password"}
                  className="lp-input has-toggle"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="lp-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <div className="lp-field">
              <label className="lp-label" htmlFor="lp-pass2">{tr("දෙවන මුරපදය / Second Password")}</label>
              <div className="lp-input-wrap">
                <span className="lp-input-icon" aria-hidden="true">🔐</span>
                <input
                  id="lp-pass2"
                  type={showPassword2 ? "text" : "password"}
                  className="lp-input has-toggle"
                  value={password2}
                  onChange={(e) => setPassword2(e.target.value)}
                  placeholder="Enter your second password"
                  autoComplete="off"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="lp-toggle"
                  onClick={() => setShowPassword2(!showPassword2)}
                >
                  {showPassword2 ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <div className="lp-options">
              <label className="lp-remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>{tr("මතක තබා ගන්න")}</span>
              </label>
              <a href={`${APP_BASE}/forgot-password`} className="lp-link">
                Forgot password?
              </a>
            </div>

            <button type="submit" className="lp-submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <span className="lp-spinner" aria-hidden="true"></span>
                  Authenticating...
                </>
              ) : (
                tr("පිවිසෙන්න · Sign In →")
              )}
            </button>

            <div className="lp-register">
              New user?{" "}
              <a href={`${APP_BASE}/register`} className="lp-link">
                Create an account
              </a>
            </div>
          </form>

          <div className="lp-hint">Demo: admin / password123</div>

          <div className="lp-footer">© {new Date().getFullYear()} {SHOP_NAME}</div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
