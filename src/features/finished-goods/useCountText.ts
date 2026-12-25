import { useTranslation } from 'react-i18next';

/** "7 packs + 34" / "12 pieces" for an entry. */
export function useCountText() {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language);
  return (packs: number, loose: number, unit: boolean) =>
    unit
      ? t('finished_goods.unitCount', { n: nf.format(loose) })
      : t('finished_goods.packsLoose', { packs: nf.format(packs), loose: nf.format(loose) });
}
