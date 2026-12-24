import { redirect } from "next/navigation";

/** The old car tab's address. Cars is its own section now. */
export default function CarRedirectPage() {
  redirect("/cars");
}
