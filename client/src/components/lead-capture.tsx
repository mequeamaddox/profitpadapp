import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckCircle2, Mail } from "lucide-react";

/** Homepage box: email in, free Reseller Fee & Write-Off Cheat Sheet out. */
export default function LeadCapture({ source = "homepage" }: { source?: string }) {
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(""); // honeypot
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, company, source }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Something went wrong");
      }
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("error");
    }
  };

  return (
    <div className="mx-auto max-w-3xl rounded-2xl border border-border bg-card p-6 shadow-card sm:p-10">
      {state === "done" ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <CheckCircle2 className="h-10 w-10 text-primary" />
          <h3 className="text-2xl font-bold">Check your inbox</h3>
          <p className="text-slate-600">Your cheat sheet is on its way. If you don't see it in a few minutes, look in Promotions or Spam.</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <Mail className="h-6 w-6" />
          </div>
          <h3 className="text-2xl font-bold sm:text-3xl">Free: the Reseller Fee &amp; Write-Off Cheat Sheet</h3>
          <p className="max-w-xl text-slate-600">
            What eBay, Poshmark, Mercari and others really take, the write-offs most flippers miss, and the one formula for your
            real profit. Straight to your inbox.
          </p>
          <form onSubmit={submit} className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
            <Input
              type="email"
              required
              placeholder="you@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label="Email address"
              className="h-11"
            />
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />
            <Button type="submit" className="h-11 shrink-0" disabled={state === "sending"}>
              {state === "sending" ? "Sending…" : "Send it to me"}
            </Button>
          </form>
          {state === "error" && <p className="text-sm text-red-600">{error}</p>}
          <p className="text-xs text-slate-500">A few useful emails for resellers, then you decide. Unsubscribe any time.</p>
        </div>
      )}
    </div>
  );
}
