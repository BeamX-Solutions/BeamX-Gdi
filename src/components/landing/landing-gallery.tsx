import { billingConfig } from "@/billing/config";
import {
  landingTools,
  previewMessages,
  previewReport,
} from "@/components/fixtures/landing";
import { PRIVACY_PATH } from "@/legal/config";
import { LandingCall, LandingSteps, LandingTools } from "./landing-page";
import { ProductPreview } from "./product-preview";

/**
 * The landing page's parts on fixture data, for `/design` (spec 0018). The hero and the
 * footer stay on the page itself: their `h1` and footer landmark belong to it alone.
 */
export function LandingGallery() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-xl flex-col gap-2">
        <h3 className="font-semibold">Product preview</h3>
        <ProductPreview messages={previewMessages} report={previewReport} />
      </div>
      <div className="overflow-hidden rounded-xl border">
        <LandingTools
          tools={landingTools}
          ngnPerCredit={billingConfig.ngnPerCredit}
        />
        <LandingSteps />
        <LandingCall privacyHref={PRIVACY_PATH} />
      </div>
    </div>
  );
}
