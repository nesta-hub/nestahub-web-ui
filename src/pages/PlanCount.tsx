import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Minus, Plus } from "lucide-react";
import { Layout } from "@/components/layout";
import { CARD, PlanThumb, SAGE } from "@/components/plans/kit";
import { BigButton } from "@/components/subscription-tab/BottomSheet";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { useAuth } from "@/contexts/AuthContext";
import { plusDays } from "@/lib/planMaths";
import { PLAN_CODES, PlanApiError, hourText, kindName, kindTitle, plansApi, type CountFigure, type CountView, type PlanKind, type Ymd } from "@/lib/plans";
import { brandedName, clearPlanToken, formatDay } from "@/lib/subscriptionBoxes";
import { cn } from "@/lib/utils";

/** The evening question, as the WhatsApp bot asks it (AC 10). */
function question(f: CountFigure): { label: string; sub?: string } {
  switch (f.figure) {
    case "changes_per_day":
      return f.item.kind === "diapers"
        ? { label: "How many diapers did you use today?", sub: "Count every change, including the night ones." }
        : { label: "How many diaper changes today?", sub: "Count every change, including the night ones." };
    case "wipes_per_change":
      return { label: "How many wipes did you use for a usual change today?" };
    case "bottles":
      return { label: "How many bottles of formula today?" };
    case "scoops":
      return { label: "How many scoops in each bottle?" };
  }
}

const keyOf = (f: Pick<CountFigure, "figure" | "variantId">) => `${f.figure}:${f.variantId ?? ""}`;

const valid = (value: string, f: CountFigure) => {
  const n = Number(value);
  return value !== "" && Number.isInteger(n) && n >= f.min && n <= f.max;
};

/** "tomorrow", or the day. */
const dayWord = (day: Ymd, today: Ymd) => (day === plusDays(today, 1) ? "tomorrow" : `on ${formatDay(day)}`);

/** Daily use in her words: "8 diapers", "18 wipes", "108 g of formula". */
const dailyUseWords = (kind: PlanKind, dailyUse: number) => (kind === "formula" ? `${Math.round(dailyUse)} g of formula` : `${Math.round(dailyUse)} ${kindName(kind)}`);

/** One number for tonight's count: minus, the number, plus, with its range under it. */
function CountField({ f, value, onChange }: { f: CountFigure; value: string; onChange: (v: string) => void }) {
  const id = `count-${keyOf(f).replace(/[^a-z0-9_-]/gi, "-")}`;
  const n = Number(value);
  const bad = value !== "" && !valid(value, f);
  const { label, sub } = question(f);
  // Empty, the first tap lands on the typical number; after that, one at a time within the range.
  const step = (d: number) => onChange(String(value === "" ? (f.typical ?? f.min) : Math.min(f.max, Math.max(f.min, n + d))));
  return (
    <div className="border-t border-[#EEE8E1] pt-4 first:border-0 first:pt-0">
      <label htmlFor={id} className="block text-[20px] font-bold leading-[26px] tracking-[-0.01em]">
        {label}
      </label>
      {sub && <p className="mt-1 text-[13px] text-shop-muted">{sub}</p>}
      <div className="mt-4 flex items-center gap-2">
        <button type="button" aria-label="Fewer" onClick={() => step(-1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          placeholder={f.typical === null ? undefined : String(f.typical)}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-err`}
          className={cn("h-14 w-24 rounded-2xl border-2 bg-white text-center text-[22px] font-bold placeholder:text-[#B5AA9F] focus:outline-none focus:ring-2 focus:ring-shop-ink", bad ? "border-[#9A4A3A]" : "border-shop-line")}
        />
        <button type="button" aria-label="More" onClick={() => step(1)} className={cn("flex h-12 w-12 items-center justify-center rounded-full border border-shop-line bg-white", FOCUS_RING)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p id={`${id}-err`} className={cn("mt-1.5 text-[12.5px]", bad ? "font-semibold text-[#9A4A3A]" : "text-shop-muted")}>
        {bad ? `Enter a number from ${f.min} to ${f.max}.` : `A number from ${f.min} to ${f.max}.`}
      </p>
    </div>
  );
}

/** Tonight's questions, one card per item. */
function CountForm({ view, onSaved }: { view: CountView; onSaved: (before: CountView, next: CountView, values: string[]) => void }) {
  const { session } = useAuth();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(view.figures.map((f) => [keyOf(f), f.saved === null ? "" : String(f.saved)])));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = view.figures.every((f) => valid(values[keyOf(f)] ?? "", f));

  // The questions are grouped by item (formula: bottles and scoops together).
  const groups = view.figures.reduce<Array<{ item: CountFigure["item"]; figures: CountFigure[] }>>((all, f) => {
    const group = all.find((g) => g.item.productId === f.item.productId && g.item.size === f.item.size);
    if (group) group.figures.push(f);
    else all.push({ item: f.item, figures: [f] });
    return all;
  }, []);

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const answers = view.figures.map((f) => ({ figure: f.figure, variantId: f.variantId, value: Number(values[keyOf(f)]) }));
      const next = await plansApi.saveCount(session?.access_token ?? null, { answers });
      onSaved(view, next, answers.map((a) => String(a.value)));
    } catch (error) {
      if (error instanceof PlanApiError && (error.code === PLAN_CODES.countClosed || error.code === PLAN_CODES.countNotDue)) onSaved(view, await plansApi.count(session?.access_token ?? null).catch(() => view), []);
      else setProblem(error instanceof PlanApiError && error.status === 400 ? error.message : "We couldn't save your count. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {groups.map(({ item, figures }) => (
        <section key={`${item.productId}-${item.size}`} className={cn(CARD, "mt-3 p-5")} aria-label={brandedName(item.brand, item.productName)}>
          <div className="mb-4 flex items-center gap-3">
            <PlanThumb url={item.imageUrl} className="h-11 w-11 rounded-[14px]" />
            <b className="text-[14.5px]">
              {brandedName(item.brand, item.productName)}
              {item.size ? ` ${item.size}` : ""}
            </b>
          </div>
          <div className="flex flex-col gap-4">
            {figures.map((f) => (
              <CountField key={keyOf(f)} f={f} value={values[keyOf(f)] ?? ""} onChange={(v) => setValues((prev) => ({ ...prev, [keyOf(f)]: v }))} />
            ))}
          </div>
        </section>
      ))}
      {problem && (
        <p role="alert" className="mt-3 text-center text-[13.5px] font-semibold text-[#9A4A3A]">
          {problem}
        </p>
      )}
      <div className="mt-5">
        <BigButton disabled={!ready} busy={busy} onClick={() => void save()}>
          Save today's count
        </BigButton>
      </div>
    </>
  );
}

function SageNote({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={cn(SAGE, "mt-3 p-6")} role="status">
      <div className="relative">
        <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-white">
          <Check className="h-5 w-5" strokeWidth={2.6} />
        </span>
        <h1 className="mt-3 text-[22px] font-bold leading-7">{title}</h1>
        <div className="mt-1.5 space-y-1.5 text-[14px] leading-[21px] text-[#34443A]">{children}</div>
      </div>
    </section>
  );
}

/** All her counts are in: her usage in her words and what it means for her dates (AC 12). */
function Result({ view }: { view: CountView }) {
  const items = view.result?.items ?? [];
  const one = items.length === 1 ? items[0] : null;
  // Her packs from the order she set up from: "Your 2 packs last until…" (design). Only for one item, as the api adds
  // packs up by label across her items.
  const packs = one ? (view.result?.packs ?? []).reduce((n, p) => n + p.quantity, 0) : 0;
  const what = (kind: PlanKind) => (packs === 1 ? "Your 1 pack lasts" : packs > 1 ? `Your ${packs} packs last` : `Your ${kindName(kind)} last`);
  return (
    <SageNote title={one ? `You use about ${dailyUseWords(one.kind, one.dailyUse)} a day` : "Thanks, your counts are in"}>
      {items.map((item) => (
        <p key={item.subscriptionId}>
          {!one && <b className="text-shop-ink">{kindTitle(item.kind)}: about {dailyUseWords(item.kind, item.dailyUse)} a day. </b>}
          {item.basket ? (
            <>
              Your basket on {formatDay(item.basket.date)} covers you to <b className="text-shop-ink">{formatDay(item.basket.coversTo)}</b>.
            </>
          ) : item.runOutDate ? (
            <>
              {what(item.kind)} until about <b className="text-shop-ink">{formatDay(item.runOutDate)}</b>.
              {item.reminderDate && item.deliveryDate && ` We'll remind you ${formatDay(item.reminderDate)} to pay for delivery on ${formatDay(item.deliveryDate)}.`}
            </>
          ) : null}
        </p>
      ))}
      {view.result?.topUp && (
        <p>
          What you have runs out before your monthly day.{" "}
          <Link to="/subscriptions" className="font-semibold text-shop-ink underline underline-offset-2">
            See your plan
          </Link>{" "}
          to add a top-up.
        </p>
      )}
    </SageNote>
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

/**
 * The 2-evening count for a mum without WhatsApp (AC 8): the evening email links here, `/subscriptions/count/:token`.
 * The same questions and ranges as the WhatsApp bot (AC 10), on one small page with no sign-in.
 */
export function PlanCountPage({ token }: { token: string }) {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const key = ["plan-count", token];
  const count = useQuery({ queryKey: key, queryFn: () => plansApi.count(session?.access_token ?? null, token), retry: false, refetchOnWindowFocus: false });
  // What she just saved, and for which evening: "Thanks, got it".
  const [saved, setSaved] = useState<string[] | null>(null);
  const [savedEvening, setSavedEvening] = useState<{ evening: 1 | 2; day: Ymd } | null>(null);

  const onSaved = (before: CountView, next: CountView, values: string[]) => {
    queryClient.setQueryData(key, next);
    setSaved(values.length ? values : null);
    setSavedEvening(values.length && before.evening && before.eveningDay ? { evening: before.evening, day: before.eveningDay } : null);
  };

  const view = count.data;
  const error = count.error;
  // The evening the page is about: the one to answer now, or the one she has just answered.
  const heading = view?.status === "open" && view.evening && view.eveningDay ? { evening: view.evening, day: view.eveningDay } : savedEvening;
  let body: ReactNode;
  if (count.isLoading) {
    body = (
      <div className="mt-3 animate-pulse space-y-3" role="status" aria-label="Loading your count">
        <div className="h-64 rounded-3xl bg-[#E7E2DB]" />
      </div>
    );
  } else if (error instanceof PlanApiError && error.status === 401) {
    body = (
      <Notice
        title="This link has expired"
        action={
          <Link to="/subscriptions?login=1" onClick={clearPlanToken} className={actionClass}>
            Sign in
          </Link>
        }
      >
        Sign in to see your plan.
      </Notice>
    );
  } else if (error instanceof PlanApiError && error.code === PLAN_CODES.linkOtherAccount) {
    body = <Notice title="This link is for another account">It was sent to a different account from the one you are signed in to. Sign out, then open it again.</Notice>;
  } else if (error || !view) {
    body = (
      <Notice
        title="We couldn't load your count."
        action={
          <button type="button" onClick={() => void count.refetch()} className={cn(actionClass, "mx-auto px-6")}>
            Try again
          </button>
        }
      />
    );
  } else if (view.status === "done") {
    body = <Result view={view} />;
  } else if (view.status === "closed") {
    body = (
      <Notice title="This count has closed" action={<Link to="/subscriptions" className={actionClass}>Go to Subscription</Link>}>
        You can start your plan again from your Subscription tab. The answers you gave are kept.
      </Notice>
    );
  } else if (view.status === "waiting") {
    body = saved ? (
      <SageNote title={`Thanks, got it: ${saved.join(" and ")}`}>
        <p>{view.nextEvening ? `We'll email you ${dayWord(view.nextEvening, view.today)} at about ${hourText(view.eveningHour)} for one more count.` : "We'll email you for one more count."}</p>
      </SageNote>
    ) : (
      <Notice title="Not yet">{view.nextEvening ? `Your count starts ${dayWord(view.nextEvening, view.today)}. We'll email you that evening.` : "We'll email you when it's time to count."}</Notice>
    );
  } else {
    body = (
      <>
        {saved && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-[16px] bg-[#E8EDE5] px-4 py-3 text-[13.5px] text-[#34443A]">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            Thanks, got it: {saved.join(" and ")}. One more count:
          </p>
        )}
        <CountForm key={`${view.evening}-${view.eveningDay}`} view={view} onSaved={onSaved} />
      </>
    );
  }

  return (
    <Layout showNav={false}>
      <div className="min-h-screen bg-shop-page text-shop-ink">
        <div className="mx-auto w-full max-w-[480px] px-5 pb-10 pt-8">
          {heading && (
            <p className="text-[13px] font-semibold text-shop-muted">
              Evening {heading.evening} of 2 · {formatDay(heading.day)}
            </p>
          )}
          {body}
        </div>
      </div>
    </Layout>
  );
}

export default PlanCountPage;
