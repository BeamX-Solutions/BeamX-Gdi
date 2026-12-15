/**
 * The BeamX Solutions logo at the top of every email. Email clients load images only
 * from a full address, so the file comes from the sending deploy's `appUrl`
 * (`public/brand/logo.png`, 640 x 292, shown at 140 x 64).
 */
import { Img } from "@react-email/components";

export const logoSrc = (appUrl: string): string =>
  `${appUrl.replace(/\/+$/, "")}/brand/logo.png`;

export function EmailLogo({ appUrl }: { readonly appUrl: string }) {
  return (
    <Img
      src={logoSrc(appUrl)}
      width={140}
      height={64}
      alt="BeamX Solutions"
      style={{ display: "block", margin: "0 0 24px" }}
    />
  );
}
