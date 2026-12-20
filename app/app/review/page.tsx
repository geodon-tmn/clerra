import { redirect } from "next/navigation";

/** Review became Needs attention. */
export default function Review() {
  redirect("/app/attention");
}
