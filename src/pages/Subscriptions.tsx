import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Layout } from "@/components/layout";
import { useAuth } from "@/contexts/AuthContext";
import { SignInForm } from "@/components/auth/SignInForm";
import { SubscriptionsView } from "@/components/account/SubscriptionsView";
import { DesktopSubscriptionsView } from "@/components/account/DesktopSubscriptionsView";
import { SignedOutTab } from "@/components/subscription-tab/SignedOutTab";
import { SubscriptionTab } from "@/components/subscription-tab/SubscriptionTab";
import { usePlansStatus, useSubscribeStatus } from "@/hooks/useSubscribeEnabled";
import { useIsMobile } from "@/hooks/use-mobile";

const Subscriptions = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, loading } = useAuth();
  const isMobile = useIsMobile();
  // Which experience she gets. While it is still being worked out, neither is shown.
  const status = useSubscribeStatus();
  const plans = usePlansStatus();
  // The pay screen is a focused step on a phone: no bottom navigation under its Payment Made button.
  const [payScreen, setPayScreen] = useState(false);

  if (loading || status === "loading") {
    return (
      <Layout showNav={false}>
        <div className="flex-1 flex items-center justify-center">
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </Layout>
    );
  }

  // The new Subscription tab, with the nav around it.
  if (status === "on") {
    if (!user) {
      // What Subscribe is first, then the way in. The sign-in page is in the address, so Back returns to the advert.
      return (
        <Layout>
          <SignedOutTab
            signingIn={searchParams.get("login") === "1"}
            onLogin={() => setSearchParams({ login: "1" })}
            // Back to the advert: the step back if she came from it, else (opened straight on the sign-in) replace it.
            onBack={() => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : setSearchParams({}, { replace: true }))}
          />
        </Layout>
      );
    }
    return (
      <Layout showNav={!(isMobile && payScreen)}>
        <SubscriptionTab onPayScreen={setPayScreen} plans={plans === "on"} />
      </Layout>
    );
  }

  // The page as it has always been.
  if (!user) {
    return (
      <Layout showNav={false}>
        <SignInForm
          title="Sign in to manage subscriptions"
          description="View and manage your active subscriptions"
          containerClassName="flex-1 flex flex-col items-center justify-center px-6 py-16"
        />
      </Layout>
    );
  }

  if (!isMobile) {
    return (
      <Layout showNav={false}>
        <DesktopSubscriptionsView onBack={() => navigate("/account")} />
      </Layout>
    );
  }

  return (
    <Layout showNav={false}>
      <SubscriptionsView onBack={() => navigate("/account")} />
    </Layout>
  );
};

export default Subscriptions;
