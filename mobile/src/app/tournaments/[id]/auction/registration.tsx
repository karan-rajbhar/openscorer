import { SetupPage } from "@/auction/setup/page";
import { Registration } from "@/auction/setup/registration";

export default function RegistrationPage() {
  return <SetupPage>{(now) => <Registration now={now} />}</SetupPage>;
}
