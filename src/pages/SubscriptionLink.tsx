import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Layout } from "@/components/layout";
import { SubscriptionTab, type LinkAction } from "@/components/subscription-tab/SubscriptionTab";
import { usePlansStatus, useSubscribeStatus } from "@/hooks/useSubscribeEnabled";
import { useIsMobile } from "@/hooks/use-mobile";
import { clearBoxToken, clearPlanToken, setBoxToken, setPlanToken } from "@/lib/subscriptionBoxes";
import { PlanCheckinPage } from "./PlanCheckin";
import { PlanCountPage } from "./PlanCount";
import { PlanSetupPage } from "./PlanSetup";

const ACTIONS: readonly LinkAction[] = ["pay", "edit", "open", "resume"];

/**
 * The plan links (NH-55, plans contract §2.1): setup from an email or ops (`start`, and `restart` after a setup that
 * was not finished), the web count for a mum without WhatsApp (`count`), and turning a paused plan back on
 * (`turn-on`; `resume` stays today's box link), and answering the usage check-in from its email (`checkin`, R1-5).
 */
const PLAN_ACTIONS = ["start", "restart", "count", "turn-on", "checkin"] as const;
type PlanAction = (typeof PLAN_ACTIONS)[number];

function Loading() {
  return (
    <Layout>
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="text-muted-foreground">Loading…</p>
      </div>
    </Layout>
  );
}

/**
 * Where a button in a WhatsApp or email reminder lands: `/subscriptions/pay/<token>`, and the
 * same for edit, open and resume. The token in the address is her key for this visit, so no
 * sign-in is asked for. It opens the same tab as the nav's Subscribe, with the right drawer
 * already open. If the new experience is off (or the address is wrong) she goes to the
 * ordinary Subscriptions page instead.
 *
 * A plan link (`/subscriptions/start/<token>`, restart, count, turn-on, checkin) keeps its token the same way, as the
 * plan token, and opens the plan setup, the web count, the check-in answer page, or the tab. With plans off it goes to the Subscriptions page.
 */
export default function SubscriptionLink() {
  const { action, token } = useParams();
  const planLink = PLAN_ACTIONS.includes(action as PlanAction);
  // The token must be in place before the switch is asked about (the check includes it), so it is set before the first render.
  // A link of the other kind kept from earlier in this visit is dropped: the api reads a box link first, so it would
  // stand in for this one (a plan link's setup, count or turn back on would then ask her to sign in).
  const [ready] = useState(() => {
    if (token && planLink) {
      setPlanToken(token);
      clearBoxToken();
    } else if (token) {
      setBoxToken(token);
      clearPlanToken();
    }
    return true;
  });
  const status = useSubscribeStatus();
  const plans = usePlansStatus();
  const isMobile = useIsMobile();
  const [payScreen, setPayScreen] = useState(false);
  const known = ACTIONS.includes(action as LinkAction);

  useEffect(() => {
    if (planLink) {
      if (plans === "off") clearPlanToken();
    } else if (status === "off") clearBoxToken();
  }, [planLink, plans, status]);

  if (!ready) return null;

  if (planLink && token) {
    if (plans === "loading") return <Loading />;
    if (plans === "off") return <Navigate to="/subscriptions" replace />;
    if (action === "count") return <PlanCountPage token={token} />;
    if (action === "checkin") return <PlanCheckinPage token={token} />;
    if (action === "turn-on") {
      // The tab, read with the plan link (her plan and items), with the resume sheet open on a paused plan (AC 34).
      return (
        <Layout showNav={!(isMobile && payScreen)}>
          <SubscriptionTab linkAction="turn-on" onPayScreen={setPayScreen} plans />
        </Layout>
      );
    }
    return <PlanSetupPage token={token} />;
  }

  if (!known || !token || status === "off") return <Navigate to="/subscriptions" replace />;
  if (status === "loading") return <Loading />;
  return (
    <Layout showNav={!(isMobile && payScreen)}>
      <SubscriptionTab linkAction={action as LinkAction} onPayScreen={setPayScreen} plans={plans === "on"} />
    </Layout>
  );
}
