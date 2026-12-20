import { redirect } from "next/navigation";

/** Account became Settings. */
export default function Account() {
  redirect("/app/settings");
}
