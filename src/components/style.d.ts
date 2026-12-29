import "react";

declare module "react" {
  // For the names that globals.css reads, such as "--i".
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
