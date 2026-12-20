import { redirect } from "next/navigation";

/** The Approve tab became Review. */
export default function Approve() {
  redirect("/app/attention");
}
