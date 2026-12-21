// Types for the one parts-bin element we use (the components README says to copy these in).
import "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "pb-grid": import("react").DetailedHTMLProps<import("react").HTMLAttributes<HTMLElement>, HTMLElement> & {
        cells?: unknown[];
        rows?: string[];
        columns?: string[];
        selected?: string | null;
        wrap?: boolean;
        label?: string;
        layout?: "auto" | "across" | "down";
        hideKey?: boolean;
        keyWords?: { confirmed?: string; provisional?: string; notKnown?: string };
      };
    }
  }
}
