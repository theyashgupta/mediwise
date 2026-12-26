import { Link } from "@tanstack/react-router";
import { Logo } from "@/common/components/brand/logo";
import { cn } from "@/lib/utils";
import { focusRing } from "./nav";

export function LogoLink({ size }: { size?: "default" | "large" }) {
  return (
    <Link to="/" className={cn("rounded-md", focusRing)}>
      <Logo size={size} />
    </Link>
  );
}
