import { router } from "expo-router";
import { useEffect } from "react";
import { whoami } from "../api/api";

export default function Index() {
  useEffect(() => {
    (async () => {
      try {
        const me = await whoami();
        if (me?.connected) router.replace("/(tabs)/employees");
        else router.replace("/login");
      } catch {
        router.replace("/login");
      }
    })();
  }, []);
  return null;
}
