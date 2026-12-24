import { SetupPage } from "@/auction/setup/page";
import { Registration } from "@/auction/setup/registration";
import { PART_TITLE } from "@/auction/setup/words";

export default function RegistrationPage() {
  return <SetupPage title={PART_TITLE.registration}>{(now) => <Registration now={now} />}</SetupPage>;
}
