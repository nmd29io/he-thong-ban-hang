import { useState } from "react";
import { ArrowLeft, KeyRound, LoaderCircle, LogIn, MailCheck, Store } from "lucide-react";
import { FormField } from "../FormField";

type LoginPageProps = {
  authError: string;
  authBusy: boolean;
  onSignInWithEmail: (email: string, password: string) => Promise<boolean>;
  onSendPasswordReset: (email: string) => Promise<boolean>;
  onSignInWithGoogle: () => Promise<boolean>;
};

export function LoginPage({
  authError,
  authBusy,
  onSignInWithEmail,
  onSendPasswordReset,
  onSignInWithGoogle,
}: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgotPassword, setForgotPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [formError, setFormError] = useState("");

  async function requestPasswordReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (await onSendPasswordReset(email)) setResetEmailSent(true);
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-logo"><Store size={25} /></div>
        <h1>Đăng nhập</h1>
        <p>Đăng nhập bằng Google hoặc email.</p>
        {(authError || formError) && <div className="error-banner" role="alert">{formError || authError}</div>}
        {forgotPassword ? resetEmailSent ? (
          <>
            <div className="auth-success-message" role="status"><MailCheck size={20} /><p>Nếu email này đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư của bạn.</p></div>
            <button className="text-button" type="button" onClick={() => { setForgotPassword(false); setResetEmailSent(false); }}><ArrowLeft size={15} /> Quay lại đăng nhập</button>
          </>
        ) : (
          <form onSubmit={(event) => void requestPasswordReset(event)}>
            <p>Nhập email tài khoản để nhận liên kết đặt lại mật khẩu.</p>
            <FormField label="Email"><input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></FormField>
            <button className="button button-primary" type="submit" disabled={authBusy}>{authBusy ? <LoaderCircle className="spin" size={17} /> : <MailCheck size={17} />} Gửi liên kết đặt lại mật khẩu</button>
            <button className="text-button" type="button" onClick={() => setForgotPassword(false)}><ArrowLeft size={15} /> Quay lại đăng nhập</button>
          </form>
        ) : (
          <>
            <button className="button button-secondary" type="button" onClick={() => void onSignInWithGoogle()} disabled={authBusy}>{authBusy ? <LoaderCircle className="spin" size={17} /> : <LogIn size={17} />} Đăng nhập / đăng ký với Google</button>
            <p className="helper-copy">Đăng nhập Google lần đầu sẽ tự động tạo tài khoản mới.</p>
            <form onSubmit={(event) => { event.preventDefault(); void onSignInWithEmail(email, password); }}>
              <FormField label="Email"><input autoComplete="username" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></FormField>
              <FormField label="Mật khẩu"><input autoComplete="current-password" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} /></FormField>
              <button className="button button-secondary" type="submit" disabled={authBusy}>{authBusy ? <LoaderCircle className="spin" size={17} /> : <KeyRound size={17} />} Đăng nhập email</button>
              <button className="text-button" type="button" onClick={() => { setForgotPassword(true); setFormError(""); }}>Quên mật khẩu?</button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
