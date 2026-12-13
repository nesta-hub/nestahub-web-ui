import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Minus, Plus } from "lucide-react";
import { Layout } from "@/components/layout";
import { CARD, EYEBROW, SAGE } from "@/components/plans/kit";
import { BigButton, TextButton } from "@/components/subscription-tab/BottomSheet";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { useAuth } from "@/contexts/AuthContext";
import { PLAN_CODES, PlanApiError, plansApi, type CheckinAnswer, type CheckinInput, type CheckinResult, type CheckinView } from "@/lib/plans";
import { clearPlanToken, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";

type Range = { min: number; max: number };

const valid = (value: string, r: Range) => {
  const n = Number(value);
  return value !== "" && Number.isInteger(n) && n >= r.min && n <= r.max;
};

/** One number she changes: minus, the number, plus, with its range under it (as on the web count). */
function Stepper({ id, label, range, value, onChange }: { id: string; label: string; range: Range; value: string; onChange: (v: string) => void }) {
  const n = Number(value);
  const bad = value !== "" && !valid(value, range);
  // Empty (no figure on file), the first tap lands on the lowest number; after that, one at a time within the range.
  const step = (d: number) => onChange(String(value === "" ? range.min : Math.min(range.max, Math.max(range.min, n + d))));
  return (
    <div className="border-t border-[#EEE8E1] pt-4 first:border-0 first:pt-0">
      <label htmlFor={id} className="block text-[20px] font-bold leading-[26px] tracking-[-0.01em]">
        {label}
      </label>
      <div className="mt-4 flex items-center gap-2">
        <button type="button" aria-label="Fewer" onClick={() => step(-1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-err`}
          className={cn("h-14 w-24 rounded-2xl border-2 bg-white text-center text-[22px] font-bold focus:outline-none focus:ring-2 focus:ring-shop-ink", bad ? "border-[#9A4A3A]" : "border-shop-line")}
        />
        <button type="button" aria-label="More" onClick={() => step(1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p id={`${id}-err`} className={cn("mt-1.5 text-[12.5px]", bad ? "font-semibold text-[#9A4A3A]" : "text-shop-muted")}>
        {bad ? `Enter a number from ${range.min} to ${range.max}.` : `A number from ${range.min} to ${range.max}.`}
      </p>
    </div>
  );
}

const start = (n: number | null) => (n === null ? "" : String(n));

/**
 * "No, it changed": the new number(s), starting on what her plan uses now, Save, or "Not sure? Track for 2 days".
 * Wipes alone (fix round 2b) asks her changes a day, then her wipes per change, the two her wipes a day comes from.
 */
function ChangedForm({ view, busy, onAnswer }: { view: CheckinView; busy: CheckinAnswer | null; onAnswer: (input: CheckinInput) => void }) {
  const [changes, setChanges] = useState(() => start(view.current.changesPerDay));
  const [bottles, setBottles] = useState(() => start(view.current.bottles));
  const [scoops, setScoops] = useState(() => start(view.current.scoops));
  const [wipes, setWipes] = useState(() => start(view.current.wipesPerChange));
  const formula = view.kind === "formula";
  const wipesOnly = view.kind === "wipes";
  const ready = formula
    ? valid(bottles, view.ranges.bottles) && valid(scoops, view.ranges.scoops)
    : valid(changes, view.ranges.changesPerDay) && (!wipesOnly || valid(wipes, view.ranges.wipesPerChange));

  const save = () => {
    if (!ready || busy) return;
    onAnswer(
      formula
        ? { answer: "changed", bottles: Number(bottles), scoops: Number(scoops) }
        : wipesOnly
          ? { answer: "changed", changesPerDay: Number(changes), wipesPerChange: Number(wipes) }
          : { answer: "changed", changesPerDay: Number(changes) },
    );
  };

  return (
    <>
      <section className={cn(CARD, "mt-3 p-5")} aria-label={view.productName}>
        <div className="flex flex-col gap-4">
          {formula ? (
            <>
              <Stepper id="checkin-bottles" label="How many bottles of formula a day now?" range={view.ranges.bottles} value={bottles} onChange={setBottles} />
              <Stepper id="checkin-scoops" label="How many scoops in each bottle?" range={view.ranges.scoops} value={scoops} onChange={setScoops} />
            </>
          ) : (
            <>
              <Stepper id="checkin-changes" label="How many diaper changes a day now?" range={view.ranges.changesPerDay} value={changes} onChange={setChanges} />
              {wipesOnly && <Stepper id="checkin-wipes" label="How many wipes per change?" range={view.ranges.wipesPerChange} value={wipes} onChange={setWipes} />}
            </>
          )}
        </div>
      </section>
      <div className="mt-5">
        <BigButton disabled={!ready || (!!busy && busy !== "changed")} busy={busy === "changed"} onClick={save}>
          Save
        </BigButton>
        <TextButton onClick={() => !busy && onAnswer({ answer: "track" })}>{busy === "track" ? "One moment…" : "Not sure? Track for 2 days"}</TextButton>
      </div>
    </>
  );
}

function SageNote({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className={cn(SAGE, "mt-3 p-6")} role="status">
      <div className="relative">
        <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-white">
          <Check className="h-5 w-5" strokeWidth={2.6} />
        </span>
        <h1 className="mt-3 text-[22px] font-bold leading-7">{title}</h1>
        {children && <div className="mt-1.5 space-y-1.5 text-[14px] leading-[21px] text-[#34443A]">{children}</div>}
      </div>
    </section>
  );
}

function Notice({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-3 rounded-[24px] bg-white p-6 text-center shadow-sm" role="alert">
      <h1 className="text-[20px] font-bold">{title}</h1>
      {children && <p className="mt-2 text-[14px] text-shop-muted">{children}</p>}
      {action}
    </div>
  );
}

const actionClass = cn("mt-5 flex h-12 items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING);

/** The way back to her plan, under every message on this page. */
const toTab = (onClick?: () => void) => (
  <Link to="/subscriptions" onClick={onClick} className={actionClass}>
    Go to Subscription
  </Link>
);

/** What her answer did: the new usage, her run-out day, or when the 2-evening count starts. */
function Result({ kind, outcome }: { kind: CheckinView["kind"]; outcome: CheckinResult }) {
  const { phrase, runOutDate, trackingFrom } = outcome.result;
  const lasts = runOutDate && (
    <p>
      {kind === "formula" ? "Your formula lasts" : kind === "wipes" ? "Your wipes last" : "Your diapers last"} until about <b className="text-shop-ink">{formatDay(runOutDate)}</b>.
    </p>
  );
  let title: string;
  let body: ReactNode;
  if (outcome.answeredWith === "track") {
    title = "Thanks, we'll count for 2 days";
    body = <p>{trackingFrom ? `We'll ask you on the evening of ${formatDay(trackingFrom)}, and the evening after.` : "We'll ask you over the next 2 evenings."}</p>;
  } else if (outcome.answeredWith === "changed") {
    title = phrase ?? "Thanks, your plan is updated";
    body = lasts;
  } else {
    title = "Thanks, your plan stays as it is";
    body = lasts;
  }
  return (
    <>
      <SageNote title={title}>{body}</SageNote>
      {toTab()}
    </>
  );
}

const ANSWERED_WORDS: Record<CheckinAnswer, string> = {
  still_right: "You told us it's still right.",
  changed: "You told us it changed, and your plan uses the new number.",
  track: "You chose to track it for 2 days.",
};

/**
 * The usage check-in answered from its email (R1-5): `/subscriptions/checkin/:token?answer=still_right|changed`.
 * Opening the page never answers by itself (email scanners open links): "Still right" asks for one tap, and "Changed"
 * opens the form. Styled like the web count, with no sign-in.
 */
export function PlanCheckinPage({ token }: { token: string }) {
  const { session } = useAuth();
  const [params] = useSearchParams();
  const access = session?.access_token ?? null;
  const checkin = useQuery({ queryKey: ["plan-checkin", token], queryFn: () => plansApi.checkin.get(access, token), retry: false, refetchOnWindowFocus: false });
  // The email's button: Changed opens the form; Still right (or no answer in the address) asks for the one tap.
  const [changing, setChanging] = useState(params.get("answer") === "changed");
  const [busy, setBusy] = useState<CheckinAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<CheckinResult | null>(null);
  // An answer the api refused because the check-in was already answered or has closed since the page opened.
  const [late, setLate] = useState<{ status: "answered"; answeredWith: CheckinAnswer | null } | { status: "closed" } | null>(null);
  const [invalid, setInvalid] = useState(false);

  const answer = async (input: CheckinInput) => {
    if (busy) return;
    setBusy(input.answer);
    setProblem(null);
    try {
      setOutcome(await plansApi.checkin.answer(access, input));
    } catch (error) {
      if (error instanceof PlanApiError && error.code === PLAN_CODES.checkinAnswered) {
        const answeredWith = error.body?.answeredWith;
        setLate({ status: "answered", answeredWith: typeof answeredWith === "string" ? (answeredWith as CheckinAnswer) : null });
      } else if (error instanceof PlanApiError && error.code === PLAN_CODES.checkinClosed) setLate({ status: "closed" });
      else if (error instanceof PlanApiError && error.status === 401) setInvalid(true);
      else setProblem(error instanceof PlanApiError && error.status === 400 ? error.message : "We couldn't save your answer. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const view = checkin.data;
  const error = checkin.error;
  const status = late?.status ?? view?.status;
  const answeredWith = late?.status === "answered" ? late.answeredWith : (view?.answeredWith ?? null);
  let body: ReactNode;
  if (checkin.isLoading) {
    body = (
      <div className="mt-3 animate-pulse space-y-3" role="status" aria-label="Loading your question">
        <div className="h-48 rounded-3xl bg-[#E7E2DB]" />
      </div>
    );
  } else if (invalid || (error instanceof PlanApiError && error.status === 401)) {
    body = <Notice title="This link has expired" action={toTab(clearPlanToken)}>Your plan is on your Subscription tab, where you can change your usage at any time.</Notice>;
  } else if (error instanceof PlanApiError && error.code === PLAN_CODES.linkOtherAccount) {
    body = <Notice title="This link is for another account">It was sent to a different account from the one you are signed in to. Sign out, then open it again.</Notice>;
  } else if (error || !view) {
    body = (
      <Notice
        title="We couldn't load your question."
        action={
          <button type="button" onClick={() => void checkin.refetch()} className={cn(actionClass, "mx-auto px-6")}>
            Try again
          </button>
        }
      />
    );
  } else if (outcome) {
    body = <Result kind={view.kind} outcome={outcome} />;
  } else if (status === "answered") {
    body = (
      <Notice title="You've already answered this" action={toTab()}>
        {answeredWith ? `${ANSWERED_WORDS[answeredWith]} ` : ""}You can change your usage on your Subscription tab.
      </Notice>
    );
  } else if (status === "closed") {
    body = (
      <Notice title="This question has closed" action={toTab()}>
        Your plan is on your Subscription tab, where you can change your usage at any time.
      </Notice>
    );
  } else {
    body = (
      <>
        <h1 className="mt-2 text-[24px] font-bold leading-[30px] tracking-[-0.01em]">{view.phrase}</h1>
        <p className="mt-1 text-[13.5px] text-shop-muted">{view.productName}</p>
        {changing ? (
          <ChangedForm view={view} busy={busy} onAnswer={(input) => void answer(input)} />
        ) : (
          <div className="mt-6">
            <BigButton busy={busy === "still_right"} onClick={() => void answer({ answer: "still_right" })}>
              Yes, still right
            </BigButton>
            <TextButton onClick={() => !busy && setChanging(true)}>No, it changed</TextButton>
          </div>
        )}
        {problem && (
          <p role="alert" className="mt-3 text-center text-[13.5px] font-semibold text-[#9A4A3A]">
            {problem}
          </p>
        )}
      </>
    );
  }

  return (
    <Layout showNav={false}>
      <div className="min-h-screen bg-shop-page text-shop-ink">
        <div className="mx-auto w-full max-w-[480px] px-5 pb-10 pt-8">
          <p className={EYEBROW}>{view?.firstName ? `${view.firstName}, a quick question about your plan` : "A quick question about your plan"}</p>
          {body}
        </div>
      </div>
    </Layout>
  );
}

export default PlanCheckinPage;
