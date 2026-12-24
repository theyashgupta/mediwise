import { useQuery } from "@tanstack/react-query";
import { getFamily } from "../api";

export function useFamily() {
  return useQuery({ queryKey: ["dashboard", "family"], queryFn: getFamily });
}
