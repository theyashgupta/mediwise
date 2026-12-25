import { Link } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { Button } from "@/common/components/controls/button";
import { useT } from "@/common/hooks/use-locale";

export function UploadButton() {
  const t = useT();
  return (
    <Button asChild>
      <Link to="/reports/upload">
        <Upload aria-hidden />
        {t.dashboard.upload}
      </Link>
    </Button>
  );
}
