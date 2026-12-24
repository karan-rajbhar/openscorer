import { Share2 } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { P, PICTURE_WIDTH } from "@/matches/score-picture";
import { PictureView } from "@/share/picture-view";
import { PictureFace } from "@/ui/avatar";
import { Button } from "@/ui/button";
import { Sheet } from "@/ui/sheet";
import { font, radius, useColors } from "@/ui/theme";
import { saleShareText } from "~/components/auction/sale-share-layout";
import { auctionUrl } from "./links";
import { saleOf, stillSold, type SoldTo } from "./picture-words";
import type { LiveAuction } from "./use-live-auction";

/**
 * The key beside the last sale, and the sheet it opens. The sheet belongs to
 * the page: the card with the last sale goes as the next player comes up,
 * and whoever is sharing one is not done by then.
 */
export function useShareSale(now: LiveAuction): { button: ReactNode; sheet: ReactNode } {
  const sale = saleOf(now);
  const [asked, setAsked] = useState<{ sale: SoldTo; open: boolean } | null>(null);
  const close = () => setAsked((was) => was && { ...was, open: false });
  // Nobody is told of a sale that was taken back.
  if (asked?.open && !stillSold(asked.sale, now)) close();
  return {
    button: sale ? <Button testID="share-sale" size="sm" look="outline" icon={Share2} label="Share the sale" onPress={() => setAsked({ sale, open: true })} style={{ alignSelf: "center" }} /> : null,
    sheet: (
      <Sheet open={asked?.open === true} onClose={close} title="Share the sale" note={now.auction.name}>
        {asked ? (
          <PictureView called="the sale" says={saleShareText(asked.sale, "").trim()} message={saleShareText(asked.sale, auctionUrl(now.id))} width={PICTURE_WIDTH} foot={asked.sale.tournament} onClose={close}>
            <SalePicture sale={asked.sale} />
          </PictureView>
        ) : null}
      </Sheet>
    ),
  };
}

/** In the colour of the team, as leagues post it. */
function SalePicture({ sale: { player, detail, team, code, colour, ink, price, photo, logo } }: { sale: SoldTo }) {
  const colors = useColors();
  const color = { color: ink };
  return (
    <View style={{ backgroundColor: colour, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 12, alignItems: "center" }}>
      <P style={{ ...color, fontFamily: font.extrabold, fontSize: 40, lineHeight: 46, letterSpacing: 6 }}>SOLD</P>
      <View style={{ borderRadius: radius.full, borderWidth: 5, borderColor: ink }}><PictureFace round name={player} url={photo} size={124} /></View>
      <View style={{ alignItems: "center", gap: 2 }}>
        <P v="title" center numberOfLines={2} style={color}>{player}</P>
        {detail ? <P v="small" center numberOfLines={2} style={color}>{detail}</P> : null}
      </View>
      <View style={{ alignSelf: "stretch", alignItems: "center", gap: 8, borderRadius: radius.md, padding: 14, backgroundColor: colors.card }}>
        <View style={{ alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
          <PictureFace name={team} short={code} url={logo} size={44} />
          <P v="heading" numberOfLines={2} style={{ flexShrink: 1 }}>{`to ${team}`}</P>
        </View>
        {/* "1,00,00,00,000 pts" has to fit too. */}
        <P v="title" figures numberOfLines={1} style={price.length > 14 ? undefined : { fontSize: 38, lineHeight: 44 }}>{price}</P>
      </View>
    </View>
  );
}
