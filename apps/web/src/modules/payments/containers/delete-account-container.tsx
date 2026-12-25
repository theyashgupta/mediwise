import { useT } from "@/common/hooks/use-locale";
import { DeleteAccountPage } from "../components/delete-account-page";

export function DeleteAccountContainer() {
  const copy = useT().payments.deletion;
  return <DeleteAccountPage copy={copy} />;
}
