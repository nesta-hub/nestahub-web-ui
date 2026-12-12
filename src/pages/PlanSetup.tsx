import { useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { SignInForm } from "@/components/auth/SignInForm";
import { Layout } from "@/components/layout";
import { CARD, PlanThumb, SAGE } from "@/components/plans/kit";
import { BuyerTypeStep } from "@/components/plan-setup/BuyerTypeStep";
import { dayChoiceFor, monthlyDayOf, type DayChoice } from "@/components/plan-setup/days";
import { FigureCard } from "@/components/plan-setup/FigureCard";
import { figureGroups, keptAnswers, slotDone, toFigureAnswers, typicalFor, typicalText, type SlotAnswer } from "@/components/plan-setup/figures";
import { PlanConfirmStep } from "@/components/plan-setup/PlanConfirmStep";
import { SetupDone } from "@/components/plan-setup/SetupDone";
import { BarButton, StepHeader, StepTitle, StickyBar } from "@/components/plan-setup/StepHeader";
import { FOCUS_RING } from "@/components/subscription-tab/a11y";
import { useAuth } from "@/contexts/AuthContext";
import { usePlansStatus } from "@/hooks/useSubscribeEnabled";
import { PLAN_CODES, PlanApiError, hourText, plansApi, type BuyerType, type PackLineInput, type PlanSetupInput, type PlanSetupResult, type PlanSetupView } from "@/lib/plans";
import { brandedName, clearPlanToken } from "@/lib/subscriptionBoxes";
import { formatNigerianLocal } from "@/lib/whatsappNumber";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------- words for what went wrong

/** What to say when Start is refused. */
function commitProblem(error: unknown): string {
  if (!(error instanceof PlanApiError)) return "Something went wrong. Please try again.";
  switch (error.code) {
    case PLAN_CODES.whatsappRequired:
    case PLAN_CODES.whatsappInvalid:
      return "Please check your WhatsApp number.";
    case PLAN_CODES.signInRequired:
      return "To use a different WhatsApp number, sign in first.";
    case PLAN_CODES.topUpChoiceRequired:
      return "Add the top-up, or choose I'll manage.";
    case PLAN_CODES.figureOutOfRange: {
      const { min, max } = (error.body ?? {}) as { min?: number; max?: number };
      return min !== undefined && max !== undefined ? `${min} to ${max}, please.` : error.message;
    }
    case PLAN_CODES.basketEmpty:
      return "Keep at least one pack of each product in your basket.";
    case PLAN_CODES.stateConflict:
    case PLAN_CODES.itemNotEligible:
      return "Your plan changed meanwhile. Please open it again from your Subscription tab.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}

/** "7pm, tonight and tomorrow": the first evening is today when setup finishes before 12:00 Lagos time (AC 10). */
function eveningWords(hour: number, now = new Date()): string {
  const lagosHour = (now.getUTCHours() + 1) % 24;
  return `${hourText(hour)}, ${lagosHour < 12 ? "tonight and tomorrow" : "tomorrow and the day after"}`;
}

// ---------------------------------------------------------------- the frame and the other states

/** The setup page's frame: no navigation, the shop's page colour, one column. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <Layout showNav={false}>
      <div className="min-h-screen bg-shop-page text-shop-ink">
        <div className="mx-auto w-full max-w-lg pb-[150px]">{children}</div>
      </div>
    </Layout>
  );
}

function Message({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-5 pt-5">
      <div className="rounded-[24px] bg-white p-6 text-center shadow-sm" role="alert">
        <h2 className="text-[20px] font-bold">{title}</h2>
        {children && <p className="mt-2 text-[14px] text-shop-muted">{children}</p>}
        {action}
      </div>
    </div>
  );
}

const linkButton = cn("mt-5 flex h-12 items-center justify-center rounded-[24px] bg-shop-cta text-[14px] font-bold text-shop-cream hover:bg-shop-cta-hover", FOCUS_RING);

// ---------------------------------------------------------------- the steps

interface Source {
  orderNumber?: string;
  token?: string;
  /** Products she picked under "Subscribe to more products" (`/subscriptions/add`). */
  variantIds?: string[];
}

function initialDay(view: PlanSetupView): { day: DayChoice; otherDay: number | null } {
  return dayChoiceFor(view.plan?.monthlyDay ?? view.settings.suggestedMonthlyDay);
}

/** The three steps, from what the setup view says (her items, her earlier answers, the typical figures). */
function SetupSteps({ view, accessToken, leave, firstBack }: { view: PlanSetupView; accessToken: string | null; leave: () => void; firstBack: string }) {
  const queryClient = useQueryClient();
  const added = view.mode === "add";
  // Restart keeps her buyer type and day (AC 13); a fixed schedule keeps the type it had.
  const keptBuyer = view.mode !== "new" ? (view.plan?.buyerType ?? null) : null;

  // Adding to a live plan skips step 1 (the plan already has a type and a day); a restart starts on her questions.
  const [step, setStep] = useState<1 | 2 | 3 | "done">(added || (view.mode === "restart" && keptBuyer) ? 2 : 1);
  const [picked, setPicked] = useState<string[]>(() => view.items.filter((i) => i.eligible && i.preselected).map((i) => i.variantId));
  const [buyer, setBuyer] = useState<BuyerType | null>(keptBuyer);
  const [{ day, otherDay }, setDay] = useState(() => initialDay(view));
  const [answers, setAnswers] = useState<Record<string, SlotAnswer>>(() => keptAnswers(view.savedFigures));
  const [why, setWhy] = useState<string | null>(null);
  const [topUp, setTopUp] = useState<"add" | "declined" | null>(null);
  const [overrides, setOverrides] = useState<Record<string, PackLineInput[]>>({});
  const [remindTopUp, setRemindTopUp] = useState(false);
  const [whatsapp, setWhatsapp] = useState(() => {
    const raw = view.customer.whatsappNumber ?? view.customer.phone ?? "";
    return formatNigerianLocal(raw) ?? raw;
  });
  const [noWhatsapp, setNoWhatsapp] = useState(view.plan?.noWhatsapp ?? false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [result, setResult] = useState<PlanSetupResult | null>(null);

  const pickedItems = view.items.filter((i) => picked.includes(i.variantId));
  const groups = figureGroups(pickedItems);
  const slots = groups.flatMap((g) => g.slots);
  const figures = toFigureAnswers(slots, answers);
  const tracked = figures.some((f) => f.mode === "track");
  const planBuyer = added ? (view.plan?.buyerType ?? "runout") : buyer;
  const monthlyDay = added ? (view.plan?.monthlyDay ?? null) : monthlyDayOf(day, otherDay);
  const monthly = planBuyer === "monthly";

  const input: PlanSetupInput | null = planBuyer
    ? {
        ...(view.orderNumber ? { orderNumber: view.orderNumber } : {}),
        variantIds: picked,
        buyerType: planBuyer,
        ...(monthly && monthlyDay ? { monthlyDay } : {}),
        figures,
        ...(Object.keys(overrides).length ? { basketOverrides: overrides } : {}),
      }
    : null;

  const preview = useQuery({
    queryKey: ["plan-preview", added, input],
    queryFn: () => {
      const body = input as PlanSetupInput;
      if (!added) return plansApi.preview(accessToken, body);
      const { buyerType: _buyer, monthlyDay: _day, ...rest } = body;
      return plansApi.previewAddItems(accessToken, rest);
    },
    enabled: step === 3 && !!input,
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const previewProblem = preview.error ? (preview.error instanceof PlanApiError && preview.error.status === 400 ? preview.error.message : "We couldn't work out your plan.") : null;

  const back = () => {
    setProblem(null);
    if (step === 1 || (step === 2 && added)) leave();
    else setStep(step === 3 ? 2 : 1);
  };

  const start = async () => {
    const shown = preview.data;
    if (!input || !shown || busy) return;
    setBusy(true);
    setProblem(null);
    const proposed = monthly && shown.topUp?.status === "proposed" && !shown.estimate;
    const body: PlanSetupInput = {
      ...input,
      ...(proposed && topUp ? { topUp } : {}),
      ...(remindTopUp ? { remindTopUp: true } : {}),
      ...(tracked ? (noWhatsapp ? { noWhatsapp: true } : { whatsappNumber: whatsapp.trim() }) : {}),
    };
    try {
      let done: PlanSetupResult;
      if (added) {
        const { buyerType: _buyer, monthlyDay: _day, ...rest } = body;
        done = await plansApi.addItems(accessToken, rest);
      } else {
        done = await plansApi.commit(accessToken, body);
      }
      await queryClient.invalidateQueries({ queryKey: ["subscription-tab"] });
      await queryClient.invalidateQueries({ queryKey: ["plan-offer"] });
      setResult(done);
      setStep("done");
    } catch (error) {
      setProblem(commitProblem(error));
    } finally {
      setBusy(false);
    }
  };

  const total = added ? 2 : 3;
  const shownStep = step === "done" ? total : added ? step - 1 : step;

  if (step === "done" && result) return <SetupDone result={result} added={added} />;

  return (
    <>
      <StepHeader step={shownStep} total={total} onBack={back} backLabel={shownStep === 1 ? firstBack : "Back"} viaLink={view.viaLink} />
      {step === 1 && (
        <BuyerTypeStep
          items={view.items}
          picked={picked}
          onPick={setPicked}
          buyer={buyer}
          onBuyer={setBuyer}
          day={day}
          otherDay={otherDay}
          onDay={(d, o) => setDay({ day: d, otherDay: o })}
          suggestedDay={view.settings.suggestedMonthlyDay}
          onContinue={() => setStep(2)}
        />
      )}
      {step === 2 && (
        <>
          <div className="px-5 pt-5">
            <StepTitle>What we need to know</StepTitle>
            <div className="mt-5 flex flex-col gap-4">
              {groups.map(({ item, slots: itemSlots, changesFromDiapers }) => (
                <section key={item.variantId} aria-label={brandedName(item.brand, item.productName)} className={cn(CARD, "p-4")}>
                  <div className="mb-4 flex items-center gap-2.5">
                    <PlanThumb url={item.imageUrl} className="h-10 w-10 rounded-[12px]" />
                    <span className="min-w-0 leading-5">
                      <span className="block text-[14px] font-semibold">{brandedName(item.brand, item.productName)}</span>
                      <span className="block text-[12.5px] text-shop-muted">{item.variantLabel ?? item.size}</span>
                    </span>
                  </div>
                  <div className="flex flex-col gap-4">
                    {itemSlots.map((s) => {
                      const typical = typicalFor(view, s);
                      const range = view.figureRanges[s.figure];
                      return (
                        <FigureCard
                          key={s.key}
                          id={`fig-${s.key.replace(/[^a-z0-9_-]/gi, "-")}`}
                          figure={s.figure}
                          answer={answers[s.key]}
                          onChange={(a) => setAnswers((prev) => ({ ...prev, [s.key]: a }))}
                          typical={typical}
                          hint={typicalText(s, typical)}
                          min={range.min}
                          max={range.max}
                          whyOpen={why === s.key}
                          onWhy={() => setWhy(why === s.key ? null : s.key)}
                          eveningHour={view.settings.eveningHour}
                        />
                      );
                    })}
                    {changesFromDiapers && (
                      <p className="flex items-center gap-1.5 border-t border-[#EEE8E1] pt-3 text-[12.5px] text-shop-muted first:border-0 first:pt-0">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Changes a day: from your diapers.
                      </p>
                    )}
                  </div>
                </section>
              ))}
            </div>
          </div>
          <StickyBar hint={slots.every((s) => slotDone(s, answers[s.key], view.figureRanges)) ? undefined : "Answer each question, or tap Not sure?"}>
            <BarButton disabled={!slots.every((s) => slotDone(s, answers[s.key], view.figureRanges))} onClick={() => setStep(3)}>
              Proceed
            </BarButton>
          </StickyBar>
        </>
      )}
      {step === 3 && (
        <PlanConfirmStep
          mode={view.mode}
          monthly={monthly}
          monthlyDay={monthlyDay}
          fromOrder={!!view.orderNumber}
          plan={preview.data}
          loading={preview.isFetching}
          previewProblem={previewProblem}
          onRetry={() => void preview.refetch()}
          topUp={topUp}
          onTopUp={setTopUp}
          remindTopUp={remindTopUp}
          onBasket={(o, r) => {
            setOverrides(o);
            setRemindTopUp(r);
          }}
          tracked={tracked}
          whatsapp={whatsapp}
          onWhatsapp={setWhatsapp}
          noWhatsapp={noWhatsapp}
          onNoWhatsapp={setNoWhatsapp}
          eveningWords={eveningWords(view.settings.eveningHour)}
          busy={busy}
          problem={problem}
          onStart={() => void start()}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------- the page

/**
 * Loads the setup view, and shows what to do when it cannot. `onLeave`: where Back on the first step goes (the
 * products she picked from, for Subscribe to more); by default where she came from.
 */
function SetupFlow({ source, accessToken, onLeave }: { source: Source; accessToken: string | null; onLeave?: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut } = useAuth();
  const setup = useQuery({
    queryKey: ["plan-setup", source.orderNumber ?? null, source.token ?? null, source.variantIds?.join(",") ?? null, user?.id ?? "link"],
    queryFn: () => plansApi.setup(accessToken, source),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  // Back to where she came from (the order page), or the shop when she landed here directly.
  const leave = onLeave ?? (() => (location.key !== "default" ? navigate(-1) : navigate("/shop")));
  const firstBack = source.variantIds ? "Back to products" : "Back to your order";
  const error = setup.error;

  if (setup.isLoading) {
    return (
      <>
        <StepHeader step={1} total={3} onBack={leave} backLabel={firstBack} />
        <div className="animate-pulse space-y-3 px-5 pt-5" aria-label="Loading your items" role="status">
          <div className="h-10 w-3/4 rounded-xl bg-[#E7E2DB]" />
          <div className="h-16 rounded-3xl bg-[#E7E2DB]" />
          <div className="h-16 rounded-3xl bg-[#E7E2DB]" />
          <div className="h-20 rounded-3xl bg-[#E7E2DB]" />
        </div>
      </>
    );
  }
  if (error instanceof PlanApiError && error.status === 401) {
    return (
      <Message
        title="This link has expired"
        action={
          <Link to="/subscriptions?login=1" onClick={clearPlanToken} className={linkButton}>
            Sign in
          </Link>
        }
      >
        Sign in to set up your plan.
      </Message>
    );
  }
  if (error instanceof PlanApiError && error.code === PLAN_CODES.linkOtherAccount) {
    return (
      <Message
        title="This link is for another account"
        action={
          <button type="button" onClick={() => void signOut()} className={cn(linkButton, "w-full")}>
            Sign out
          </button>
        }
      >
        It was sent to a different account from the one you are signed in to. Sign out, then open it again.
      </Message>
    );
  }
  if (error instanceof PlanApiError && error.status === 404) return <Message title="We couldn't find that order." />;
  if (error instanceof PlanApiError && error.code === PLAN_CODES.orderNotEligible) {
    return (
      <Message title="This order can't start a plan" action={<Link to="/subscriptions" className={linkButton}>Go to Subscription</Link>}>
        Only a paid shop order can. You can also start one from your Subscription tab.
      </Message>
    );
  }
  if (error || !setup.data) {
    return (
      <Message
        title="We couldn't load your items."
        action={
          <button type="button" onClick={() => void setup.refetch()} className={cn(linkButton, "mx-auto w-auto px-6")}>
            Try again
          </button>
        }
      />
    );
  }
  if (setup.data.status === "nothing") {
    return (
      <div className="px-5 pt-5">
        <section className={cn(SAGE, "p-6")}>
          <div className="relative">
            <h2 className="text-[22px] font-bold leading-7 tracking-[-0.02em]">Already on your plan</h2>
            <p className="mt-1.5 text-[14px] text-[#34443A]">Nothing else here can go on a plan.</p>
            <Link to="/subscriptions" className={cn("mt-4 flex h-12 items-center justify-center rounded-[24px] bg-white/[0.72] text-[14px] font-semibold", FOCUS_RING)}>
              See my plan
            </Link>
          </div>
        </section>
      </div>
    );
  }
  return <SetupSteps view={setup.data} accessToken={accessToken} leave={leave} firstBack={firstBack} />;
}

/**
 * The setup for products picked under "Subscribe to more products" (`/subscriptions/add`, spec §5.2, §5.4a): with a
 * live plan, What we need to know and Your plan, saved through add-items (setup mode `add`); with none, the whole
 * 3-step setup (`GET /plans/setup?variantIds=`). Back on the first step returns to the products.
 */
export function PlanSetupForProducts({ variantIds, onBack }: { variantIds: string[]; onBack: () => void }) {
  const { session } = useAuth();
  const source = useMemo(() => ({ variantIds }), [variantIds]);
  return (
    <Frame>
      <SetupFlow source={source} accessToken={session?.access_token ?? null} onLeave={onBack} />
    </Frame>
  );
}

/**
 * Set up a plan (AC 1–9, 13, 22–22d): `/subscriptions/setup/:orderNumber` from the order page, `/subscriptions/setup`
 * from the tab, and `/subscriptions/start/:token` or `/subscriptions/restart/:token` from an email or ops' link (no
 * sign-in needed). Plans off: her Subscription page, as before.
 */
export function PlanSetupPage({ orderNumber, token }: Omit<Source, "variantIds">) {
  const plans = usePlansStatus();
  const { user, session, loading } = useAuth();
  const source = useMemo(() => ({ orderNumber, token }), [orderNumber, token]);

  if (loading || plans === "loading") {
    return (
      <Layout showNav={false}>
        <div className="flex flex-1 items-center justify-center">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </Layout>
    );
  }
  if (plans === "off") return <Navigate to="/subscriptions" replace />;
  if (!user && !token) {
    return (
      <Layout>
        <SignInForm title="Sign in to set up your plan" description="Your order, your items, your reminders" containerClassName="flex flex-1 flex-col items-center justify-center px-6 py-16" />
      </Layout>
    );
  }
  return (
    <Frame>
      <SetupFlow source={source} accessToken={session?.access_token ?? null} />
    </Frame>
  );
}

export default PlanSetupPage;
