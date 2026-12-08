import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, LoaderCircle, LogIn, LogOut, UserRound } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

export default function Account() {
  const utils = trpc.useUtils();
  const account = trpc.accounts.me.useQuery(undefined, { retry: false });
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const finishSignIn = async () => {
    setPassword("");
    await utils.accounts.me.invalidate();
    await account.refetch();
    toast.success("Your PlayNaija account is ready.");
  };
  const register = trpc.accounts.register.useMutation({
    onSuccess: finishSignIn,
    onError: error => toast.error(error.message),
  });
  const login = trpc.accounts.login.useMutation({
    onSuccess: finishSignIn,
    onError: error => toast.error(error.message),
  });
  const logout = trpc.accounts.logout.useMutation({
    onSuccess: async () => {
      await utils.accounts.me.invalidate();
      await account.refetch();
      toast.success("You have been signed out.");
    },
    onError: error => toast.error(error.message),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (mode === "register") register.mutate({ name: name.trim(), email: email.trim(), password });
    else login.mutate({ email: email.trim(), password });
  };
  const busy = register.isPending || login.isPending;

  return (
    <main className="min-h-screen bg-[#0b0d0b] px-4 py-12 text-[#f2f4eb]">
      <div className="mx-auto max-w-lg">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-[#c5f36a]">
          <ArrowLeft size={16} /> Back to PlayNaija
        </Link>
        <section className="rounded-2xl border border-white/10 bg-[#141714] p-6 shadow-xl sm:p-8">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#c5f36a]/10 text-[#c5f36a]"><UserRound size={22} /></div>
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#a9b295]">PlayNaija account</p>
          {account.data ? (
            <>
              <h1 className="mt-2 text-2xl font-semibold">Your profile</h1>
              <dl className="mt-6 space-y-4 text-sm">
                <div><dt className="text-[#a9b295]">Name</dt><dd className="mt-1">{account.data.name}</dd></div>
                <div><dt className="text-[#a9b295]">Email</dt><dd className="mt-1">{account.data.email}</dd></div>
                <div><dt className="text-[#a9b295]">Joined</dt><dd className="mt-1">{new Date(account.data.createdAt).toLocaleDateString()}</dd></div>
              </dl>
              <div className="mt-6 rounded-xl border border-white/10 p-4 text-sm text-[#a9b295]">Your download history will appear here once free downloads are enabled for the production catalogue.</div>
              <button className="mt-6 inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm hover:border-[#c5f36a]/60" onClick={() => logout.mutate()} disabled={logout.isPending}>
                {logout.isPending ? <LoaderCircle className="animate-spin" size={16} /> : <LogOut size={16} />} Sign out
              </button>
            </>
          ) : (
            <>
              <h1 className="mt-2 text-2xl font-semibold">{mode === "login" ? "Sign in" : "Create your account"}</h1>
              <p className="mt-2 text-sm leading-6 text-[#a9b295]">A free account lets you keep your PlayNaija profile and, when downloads are enabled, your download history.</p>
              <form className="mt-6 space-y-4" onSubmit={submit}>
                {mode === "register" && (
                  <label className="block text-sm">Name
                    <input className="mt-2 w-full rounded-lg border border-white/15 bg-[#0b0d0b] px-3 py-3 text-[#f2f4eb] outline-none focus:border-[#c5f36a]" autoComplete="name" value={name} onChange={event => setName(event.target.value)} required maxLength={160} />
                  </label>
                )}
                <label className="block text-sm">Email
                  <input className="mt-2 w-full rounded-lg border border-white/15 bg-[#0b0d0b] px-3 py-3 text-[#f2f4eb] outline-none focus:border-[#c5f36a]" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={320} />
                </label>
                <label className="block text-sm">Password
                  <input className="mt-2 w-full rounded-lg border border-white/15 bg-[#0b0d0b] px-3 py-3 text-[#f2f4eb] outline-none focus:border-[#c5f36a]" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={event => setPassword(event.target.value)} required minLength={mode === "register" ? 12 : 1} maxLength={256} />
                  {mode === "register" && <span className="mt-1 block text-xs text-[#a9b295]">Use at least 12 characters.</span>}
                </label>
                <button className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#c5f36a] px-4 py-3 font-semibold text-[#11150c] disabled:opacity-60" type="submit" disabled={busy || account.isLoading}>
                  {busy ? <LoaderCircle className="animate-spin" size={17} /> : <LogIn size={17} />}
                  {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create free account"}
                </button>
              </form>
              <p className="mt-5 text-center text-sm text-[#a9b295]">
                {mode === "login" ? "New to PlayNaija?" : "Already registered?"}{" "}
                <button className="font-semibold text-[#c5f36a]" onClick={() => setMode(mode === "login" ? "register" : "login")}>
                  {mode === "login" ? "Create an account" : "Sign in"}
                </button>
              </p>
              {account.isError && account.error.data?.code !== "UNAUTHORIZED" && <p className="mt-4 text-sm text-red-300" role="alert">We could not check your account session. Please refresh and try again.</p>}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
