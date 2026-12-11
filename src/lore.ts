import type { SettlementId } from './economySimulation';

/**
 * Dünyanın ortak lore'u (bkz. docs/dunya-lore.md). Anlatıcıya kısa tutulur: her brief'te
 * yalnızca dünya satırı ve oyuncunun bulunduğu (ya da en yakın) yerleşimin satırı gider.
 */

/** Takvim: yıllar Büyük Yangın'dan sayılır. Oyunun 0. yılı 312 Y.S.'dir. */
export const START_YEAR_YS = 312;

export function yearLabel(gameYear: number): string {
  return `${START_YEAR_YS + gameYear} Y.S. (Yangından Sonra)`;
}

/** Herkesin bildiği temel gerçekler (tek satır) */
export const WORLD_LORE =
  'DÜNYA: Doğu Kıtası. Yıllar Büyük Yangın\'dan sayılır (Y.S.); 312 yıl önce Yıldız Kulesi\'nden çıkan alev ormanın üçte birini yaktı, elfler bir insan kervanını suçladı ve elf-insan güvensizliği o günden kalma. Goblinler yanık topraklarda çoğaldı. ' +
  'İnanç gündelik hayattadır, tanrılar ortada dolaşmaz: insanlar Ocak ruhuna ve yolcuları koruyan Yolcu\'ya, elfler ölülerin anısını taşıyan Kök\'e, hayvan-soylular av yeminlerinin tanığı Ay Ana\'ya inanır; goblinler aç "Büyük Ağız"dan korkar. ' +
  'Büyü neredeyse yoktur: bilinen tek güç bitkilerden damıtılan özdür (elf şifa özü); ateş ve kuvvet büyüsü ("kule büyüsü") yangından beri yasak ve unutulmaya yüz tutmuş. Şifacılar, otçular ve dua edenlerin etkisi küçüktür. ' +
  'Kıtanın ötesi: batı dağlarında cüceler, güney bozkırlarında paralı asker orklar (goblinlerle akraba değildir, karıştırılınca kızarlar), kuzey kıyısında iki metreye varan boylarıyla Kuzeyliler; Altınova\'da hepsinden birkaçı yaşar.';

/** Yerleşim başına yerlilerin bildiği kısa özet */
export const SETTLEMENT_LORE: Partial<Record<SettlementId, string>> = {
  altinova:
    'Altınova ~450 yıl önce Doğu Kervan Yolu üstünde bir tuz pazarı olarak doğdu; bugün kıtanın en karışık şehri. Şifahane rahibeleri Ocak\'a dua eder. Kış Gündönümü Ateşleri en büyük şenliğidir. Cüce demirciler, ork paralı askerler ve Kuzeyli kervan muhafızları gündelik hayatın parçasıdır.',
  yesilkoru:
    'Yeşilkoru ~900 yıllık elf şehridir; her ağaç bir ölünün anısını Kök\'e taşır, bu yüzden ağaç kesmek ve yalan kayıt en büyük günahtır. Yıldız Kulesi yangından beri mühürlüdür; arşivi yabancıya kapalıdır. Yedi Dal Konseyi Şöleni\'nde yangında ölenlerin adları okunur.',
  camliyuva:
    'Çamlıyuva\'yı ~400 yıl önce kuzey çamlarından inen hayvan-soylu klanlar kurdu. Av yeminleri dolunayda Ay Ana önünde edilir; yemin bozan klandan atılır. Kurtpençe ile Vaşakkulak klanları arasında eski bir kan davası vardır. Av Şenliği dolunayda yapılır.',
  basakbuku:
    'Başakbükü buğday tarlalarıyla yaşayan bir insan köyüdür. Her evin ocağında bir koruyucu ruh olduğuna inanılır; yeni bir ocak ilk ekmekle tanıtılır. Hasat Bayramı\'nda Yolcu için yol kenarına bir tabak bırakılır.',
  sogutcay:
    'Söğütçay derenin iki yakasına kurulmuş bir balıkçı ve oduncu köyüdür. Sonbaharda Balık Dönümü\'nde ilk tütsülenmiş balık dereye geri bırakılır. Köy neden hiç goblin baskını yemediğini sormaz; yaşlılar bu konuda susar. Elf sınırındaki ağaçlara dokunmak yasaktır.',
};
