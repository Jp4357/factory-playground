import { cookies } from "next/headers";
import { FlashToast } from "@/components/flash-toast";
import { FLASH_COOKIE } from "@/lib/flash";

// Reads the toast a server action left behind. Re-rendered with the response to
// every action, including one that redirects.
export async function Flash() {
  const flash = (await cookies()).get(FLASH_COOKIE)?.value;
  return <FlashToast flash={flash} />;
}
