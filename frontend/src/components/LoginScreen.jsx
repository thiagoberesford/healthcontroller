import React, { useEffect, useRef, useState } from "react";
import { Card } from "./ui.jsx";
import { C } from "../theme.js";
import { sbSignIn, sbSignOut, sbUpdatePassword } from "../lib/api.js";

/* sitekey pública do hCaptcha (VITE_HCAPTCHA_SITEKEY) — se não estiver definida,
   o login funciona sem captcha (o projeto pode não ter Captcha protection ativo) */
const HC_SITEKEY = import.meta.env.VITE_HCAPTCHA_SITEKEY || "";

export default function LoginScreen({ recovery: recoveryProp = false, onRecoveryDone }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [recovery, setRecovery] = useState(recoveryProp);
  const [newPw, setNewPw] = useState("");
  const widgetRef = useRef(null);

  /* o App deteta o callback de recovery (?code= / #access_token) e passa a prop */
  useEffect(() => {
    setRecovery(recoveryProp);
  }, [recoveryProp]);

  /* carrega o script do hCaptcha uma vez (só quando há sitekey) */
  useEffect(() => {
    if (!HC_SITEKEY || document.getElementById("hcaptcha-script")) return;
    const s = document.createElement("script");
    s.id = "hcaptcha-script";
    s.src = "https://js.hcaptcha.com/1/api.js";
    s.async = true;
    s.defer = true;
    document.head.appendChild(s);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    /* token resolvido no widget (modo checkbox explícito) */
    const token =
      HC_SITEKEY && widgetRef.current
        ? widgetRef.current.querySelector('[name="h-captcha-response"]')?.value || ""
        : "";
    if (HC_SITEKEY && !token) {
      setError("confirma o captcha");
      return;
    }
    const msg = await sbSignIn(email.trim(), password, token);
    if (msg) {
      setError(msg);
      // o token é de uso único: limpa o widget para nova tentativa
      try { window.hcaptcha?.reset(); } catch {}
    }
  };

  const submitNewPw = async (e) => {
    e.preventDefault();
    setError(null);
    const msg = await sbUpdatePassword(newPw);
    if (msg) {
      setError(msg);
      return;
    }
    await sbSignOut();
    setRecovery(false);
    onRecoveryDone?.();
    setInfo("password alterada — entra com a nova password");
  };

  const inputStyle = { background: C.card2, border: `1px solid ${C.border}`, color: C.text };

  if (recovery) {
    return (
      <div className="mx-auto max-w-sm pt-10">
        <Card className="p-6">
          <h2 className="mb-1 text-lg font-bold" style={{ color: C.text }}>
            Nova password
          </h2>
          <p className="mb-4 text-xs" style={{ color: C.muted }}>
            Define a nova password da tua conta.
          </p>
          <form onSubmit={submitNewPw} className="space-y-3">
            <input
              type="password"
              required
              minLength={8}
              autoFocus
              placeholder="Nova password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full rounded-lg px-3 py-2 text-sm outline-none"
              style={inputStyle}
            />
            {error && (
              <p className="text-xs" style={{ color: C.red }}>
                {error}
              </p>
            )}
            <button
              type="submit"
              className="w-full rounded-lg py-2 text-sm font-semibold"
              style={{ background: C.teal, color: C.accentInk }}
            >
              Guardar password
            </button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-sm pt-10">
      <Card className="p-6">
        <h2 className="mb-1 text-lg font-bold" style={{ color: C.text }}>
          Entrar
        </h2>
        <p className="mb-4 text-xs" style={{ color: C.muted }}>
          Os teus dados de saúde estão protegidos — inicia sessão para os ver.
        </p>
        <form onSubmit={submit} className="space-y-3">
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none"
            style={inputStyle}
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none"
            style={inputStyle}
          />
          {HC_SITEKEY && (
            <div ref={widgetRef} className="h-captcha" data-sitekey={HC_SITEKEY} />
          )}
          {info && (
            <p className="text-xs" style={{ color: C.teal }}>
              {info}
            </p>
          )}
          {error && (
            <p className="text-xs" style={{ color: C.red }}>
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full rounded-lg py-2 text-sm font-semibold"
            style={{ background: C.teal, color: C.accentInk }}
          >
            Entrar
          </button>
        </form>
      </Card>
    </div>
  );
}
