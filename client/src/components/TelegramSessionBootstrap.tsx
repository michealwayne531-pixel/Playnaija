import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { getTelegramWebApp } from "@/lib/telegram";

export default function TelegramSessionBootstrap() {
  const webApp = getTelegramWebApp();
  const initData = webApp?.initData ?? "";
  const attemptedData = useRef<string | null>(null);
  const utils = trpc.useUtils();
  const meQuery = trpc.telegram.me.useQuery({ initData }, {
    enabled: initData.length > 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const exchange = trpc.telegram.exchangeSession.useMutation({
    onSuccess: async () => {
      await utils.telegram.me.invalidate({ initData });
    },
    onError: error => {
      toast.error(
        error.data?.code === "PRECONDITION_FAILED"
          ? "Telegram sign-in is not connected by the store owner yet."
          : "Telegram sign-in could not be verified. Reopen the Mini App from Telegram."
      );
    },
  });

  useEffect(() => {
    if (!initData) return;
    webApp?.ready?.();
    webApp?.expand?.();
  }, [initData, webApp]);

  useEffect(() => {
    if (!initData || meQuery.isLoading || meQuery.data || !meQuery.error) return;
    if (meQuery.error.data?.code !== "UNAUTHORIZED") return;
    if (attemptedData.current === initData) return;
    attemptedData.current = initData;
    exchange.mutate({ initData });
  }, [exchange, initData, meQuery.data, meQuery.error, meQuery.isLoading]);

  return null;
}
