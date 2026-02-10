import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore, getRankOptions } from "../authStore";

type AuthPageProps = {
 initialMode?: "login" | "register";
 hideToggle?: boolean;
};

export default function AuthPage({
 initialMode = "login",
 hideToggle = false,
}: AuthPageProps) {
 const navigate = useNavigate();
 const currentUser = useAuthStore((state) => state.currentUser);
 const login = useAuthStore((state) => state.login);
 const register = useAuthStore((state) => state.register);

 const [mode, setMode] = useState<"login" | "register">(initialMode);
 const [email, setEmail] = useState("");
 const [milId, setMilId] = useState("");
 const [password, setPassword] = useState("");
 const [name, setName] = useState("");
 const [rank, setRank] = useState(getRankOptions()[0] ?? "");
 const [phone, setPhone] = useState("");
 const [idNumber, setIdNumber] = useState("");
 const [notice, setNotice] = useState<string | null>(null);
 const [submitting, setSubmitting] = useState(false);

 useEffect(() => {
  if (currentUser) {
   navigate("/dashboard");
  }
 }, [currentUser, navigate]);

 useEffect(() => {
  setMode(initialMode);
 }, [initialMode]);

 const handleLogin = async (event: React.FormEvent) => {
  event.preventDefault();
  if (submitting) return;
  setSubmitting(true);
  const result = await login(milId.trim(), password);
  if (!result.ok) {
   setNotice(result.error);
   setSubmitting(false);
   return;
  }
  setNotice(null);
  setSubmitting(false);
 };

 const handleRegister = async (event: React.FormEvent) => {
  event.preventDefault();
  if (submitting) return;
  setSubmitting(true);
  const result = await register({
   name: name.trim(),
   email: email.trim() || undefined,
   password,
   rank,
   phone: phone.trim(),
   idNumber: idNumber.trim(),
  });
  if (!result.ok) {
   setNotice(result.error);
   setSubmitting(false);
   return;
  }
  setNotice(null);
  setSubmitting(false);
 };

 return (
  <div className="grid gap-6">
   <section className="card p-6">
    <div className="flex items-center justify-between">
     <div>
      <p className="section-title">Account access</p>
      <h1 className="mt-2 text-2xl font-semibold">
       {mode === "login" ? "Sign in" : "Create account"}
      </h1>
     </div>
     {!hideToggle && (
      <div className="flex items-center gap-2">
       {(["login", "register"] as const).map((tab) => (
        <button
         key={tab}
         type="button"
         onClick={() => {
          setMode(tab);
          setNotice(null);
         }}
         disabled={submitting}
         className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
          mode === tab
           ? "bg-[color:var(--ink)] text-white"
           : "border border-[color:var(--line)] text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
         }`}
        >
         {tab === "login" ? "Login" : "Register"}
        </button>
       ))}
      </div>
     )}
    </div>

    <form
     className="mt-6 space-y-4"
     onSubmit={mode === "login" ? handleLogin : handleRegister}
     aria-busy={submitting}
    >
     {mode === "register" && (
      <>
       <div>
        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Full name
        </label>
        <input
         value={name}
         onChange={(event) => setName(event.target.value)}
         required
         className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
         placeholder="Your name"
        />
       </div>
       <div className="grid gap-4 md:grid-cols-2">
        <div>
         <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Rank
         </label>
         <select
          value={rank}
          onChange={(event) => setRank(event.target.value)}
          className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
         >
          {getRankOptions().map((option) => (
           <option key={option} value={option}>
            {option}
           </option>
          ))}
         </select>
        </div>
        <div>
         <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
          Military ID
         </label>
         <input
          value={idNumber}
          onChange={(event) => setIdNumber(event.target.value)}
          required
          className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
          placeholder="Required"
         />
        </div>
       </div>
       <div>
        <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Phone
        </label>
        <input
         value={phone}
         onChange={(event) => setPhone(event.target.value)}
         className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
         placeholder="Optional"
        />
       </div>
      </>
     )}

     {mode === "login" ? (
      <div>
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Military ID
       </label>
       <input
        value={milId}
        onChange={(event) => setMilId(event.target.value)}
        required
        className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
        placeholder="Enter your ID number"
       />
      </div>
     ) : (
      <div>
       <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Email
       </label>
       <input
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
        placeholder="Optional"
       />
      </div>
     )}

     <div>
      <label className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
       Password
      </label>
      <input
       type="password"
       value={password}
       onChange={(event) => setPassword(event.target.value)}
       required
       className="mt-2 w-full rounded-xl border border-[color:var(--line)] bg-white px-3 py-2 text-sm"
       placeholder="********"
      />
     </div>

     {notice && (
      <div className="text-sm text-[color:var(--accent)]">{notice}</div>
     )}

     <button type="submit" className="primary-button w-full" disabled={submitting}>
      {submitting && <span className="spinner spinner-sm" aria-hidden="true" />}
      {submitting
       ? mode === "login"
         ? "Signing in..."
         : "Creating account..."
       : mode === "login"
         ? "Sign in"
         : "Create account"}
     </button>

     {mode === "login" && (
      <div className="text-center text-sm text-[color:var(--muted)]">
       No ID yet?{" "}
       <Link
        to="/register"
        className="font-semibold text-[color:var(--ink)] hover:underline"
       >
        Register
       </Link>
      </div>
     )}
     {mode === "register" && (
      <div className="text-center text-sm text-[color:var(--muted)]">
       Already have an ID?{" "}
       <Link
        to="/login"
        className="font-semibold text-[color:var(--ink)] hover:underline"
       >
        Sign in
       </Link>
      </div>
     )}
    </form>
   </section>
  </div>
 );
}
