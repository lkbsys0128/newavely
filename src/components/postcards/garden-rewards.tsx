import { giftBit, giftWeeks, type GiftWeek, type Seed } from "@/lib/daily-postcard";

// The small badge, opening animation and permanent garden share the same sprites.
const colors: Record<string, string> = {
  k:"#492e32", b:"#844535", d:"#b86d3b", o:"#eb9445", y:"#ffcb51", l:"#fff09c", w:"#fff9e2",
  R:"#952b36", r:"#e34b3f", f:"#ff8662", G:"#24513d", g:"#579442", a:"#bada63",
  P:"#91315e", p:"#e46294", h:"#ff9dc2", t:"#ffdeeb", V:"#312857", v:"#6450ac", m:"#a091f0",
  c:"#8ef0ed", n:"#388abd", u:"#255885",
};

function sprite(ko: string, en: string, rows: string[]) {
  // Coalesce adjacent pixels and draw just one path per colour.
  const paths: Record<string, string> = {};
  rows.forEach((row, y) => {
    for (const match of row.matchAll(/([A-Za-z])\1*/g)) {
      const [run, ink] = match;
      paths[ink] = (paths[ink] ?? "") + `M${match.index - 8} ${y - rows.length}h${run.length}v1h-${run.length}Z`;
    }
  });
  return { ko, en, paths };
}

export const rewards = {
  apple: {
    5: sprite("갓 딴 사과 바구니", "Apple basket", [
      "......bbbb......",".....b....b.....","....b......b....","....b..k.gg.b...","...gb.RrrR..b.g.",
      "..kag.rwrrk.gag.",".RrrR.RrrR.RrrR.",".rwrrR.gg.rwrrR.",".RrrR.rrrR.RrrR.","kddddddddddddddk",
      "koyoyoyoyoyoyodk",".bddddddddddddb.",".boyoyoyoyoyodb.","..bddddddddddb..","..kbbbbbbbbbbk..",
    ]),
    10: sprite("밀짚모자 허수아비", "Straw scarecrow", [
      "......yyyy......",".....ylooyy.....",".....rrrrrr.....","...yyyyyyyyyy...",".....wkwokw.....",".....wwwwwy.....",
      "......rrrrr.....","yybbbbbbbbbbbbyy","..nnnunnunrnnn..",".yn..nnyyn.r.ny.","....unnnnnu.....","....nuyyyun.....",
      "....uyybyyu.....",".......b........",".......k........","......gkg.......",
    ]),
    15: sprite("꿀벌의 오두막", "Honeybee hive", [
      ".............ww.","......dd....yky.",".....byyb.......","....ylllyy......","...boyyyyob.....","..oylllllyyo....",
      "..bdoyyyyodb....",".oylllllllyyo...",".bddoyyyyoddb...",".oyyyykkkyyyo...",".doyykkkkkyod...",".bddbbbbbbbdb...",
      "kddddddddddddk..","..db......db....","..bk......bk....",
    ]),
    20: sprite("햇살 풍차", "Orchard windmill", [
      ".by..........bb.",".byy........byb.","..byy......byy..","...bbb.rr.bbb...",".....brRRrb.....",".....rbwwbr.....",
      "....rrwkkwrr....","....RwbwwbwR....","....wbyyyyby....","...bb.wkkw.bb...","..yyb.wwww.byy..",".byb.wyyyyy.byb.",
      ".bb.wwwwwwww.bb.","....wwkkkkwy....","...yyykkkkyyy...","...bbbbbbbbbb...",
    ]),
    25: sprite("사과잼 가게", "Apple jam shop", [
      ".......kgag.....",".....RrrrRR..kb.",".....rwrfrR..bd.","....bRrrrRRbbbb.","...rrrrrrrrrrrr.","..rffrffrffrffr.",
      ".RRRRRRRRRRRRRRR",".wwrrwwrrwwrrwwr",".wwrrwwrrwwrrwwr",".b.rr..rr..rr.b.",".byyyyyyyyyyyyb.",".bwkkwkkwwkkkyb.",
      ".bwcuwcuwwkdkob.",".byyyyyywwkdyob.",".boorgrrowkdkkb.",".kkkkkkkkkkkkkk.",
    ]),
  },
  cherry: {
    5: sprite("벚꽃 화분", "Blossom pot", [
      ".......h........","......hwh.......","..pp...h....hh..",".htth..g...hwwh.",".htyh..g....hh..","..ppg..g..pg....",
      "...ggg.g.htyh.g.",".....g.g..pg.gg.","..aaggggggggg...","....ggggggg.....","...PPPPPPPPP....","...phtttthhp....",
      "....ptttthp.....","....phwwhhp.....",".....phhhp......",".....PPPPP......",
    ]),
    10: sprite("꽃비 양산", "Petal parasol", [
      ".......P........",".....pphpp......","...ppthhhtpp....","..ppthhtthhpp...","..pthhhttthhp...",".pphhhtwtthhhp..",
      "PpphhhttthhhppP.","PPP.PPP.PPP.PPP.",".......b........",".......b........",".......b........",".......b........",
      ".......b........",".......b........",".....bbbbb......",
    ]),
    15: sprite("소원 등불", "Wish lantern", [
      ".......k........","....bbbbbbb.....","...kkkkykkkk....","...kpppypPpk....","...khttythpk....","...khllylhpk....",
      "...khllylhpk....","...kpppypPpk....","...kkkkkkkkk....","......bbb.......","......bdb.......","......bdb.......",
      ".....bbdbb......","....bdddddb.....","...kkkkkkkkk....",
    ]),
    20: sprite("꽃그늘 그네", "Garden swing", [
      "..ggghhggppggg..",".ghyhggghtyhggg.",".hghggggghghhhg.",".kbbbbybbbybbbk.",".bb..d....d..bb.",
      ".bg..d....d..gb.",".hp..d....d..ph.",".bg..d....d..gb.",".bb..d....d..bb.",".bb..d....d..bb.",
      ".bb..pttttp..bb.",".bb.bddddddb.bb.",".bb..bbbbbb..bb.",".bb..........bb.","gbbg........gbbg",
    ]),
    25: sprite("벚꽃 정자", "Cherry pavilion", [
      ".......y........","......PPp.......","....PpphhpP.....","...pphhhhhpp....","..PpppppppppP...","PpphhhhhhhhhhppP",
      ".PPPPPPPPPPPPPP.",".bby.b....b.ybb.",".bbh.b....b.hbb.",".bb..b....b..bb.",".bb..b....b..bb.",".bbbbb....bbbbb.",
      ".bpwph....hpwpb.",".bbbbbbbbbbbbbb.","..dddddddddddd..",".kkkkkkkkkkkkkk.",
    ]),
  },
  star: {
    5: sprite("반딧불 랜턴", "Firefly lantern", [
      "......VVV.......",".....V...V......",".....V...V......","....vmmmmmv.....","...VvvvvvvvV....","...VclllllcV....",
      "...VlllylllV....","...VlyyyyylV....","...VllwywllV....","...VclllllcV....","...VvvvvvvvV....","....VvvvvvV.....",
      "...VVmmmmmvV....","...VVVVVVVVV....",
    ]),
    10: sprite("작은 천체망원경", "Stargazer’s telescope", [
      "............Vu..","...........VycV.",".........umVycV.",".......umcvvVyn.",".....umccvv.VV..","...Vymcvv.......",
      "..uVynvv........",".uV.nVvV........",".V....VVV.......","......VvV.......",".....V.V.V......","....Vm.V.vV.....",
      "....V..V..V.....","...V...V...V....","..VV...V...VV...",
    ]),
    15: sprite("초승달 의자", "Crescent seat", [
      "......yy........","....yll.........","...ywl..........","..ywl......l....","..yl......lyl...",".ywl.......l....",
      ".ywl............",".ywl..........y.",".yyl.........ly.","..yll......lly..","..yylllllllly...","...oyyyyyyyo....",
      ".....vvvvv......","....VmV.VmV.....","....VVV.VVV.....",
    ]),
    20: sprite("은하수 로켓", "Milky Way rocket", [
      ".......p........","......php.......",".....phthp......",".....pphpp......","....VwwwwmV.....","....VwnnnmV.....",
      "....VncwwnV.....","....VncccnV.....","....VwnnnmV.....","...pVwwwwmVp....","..phVwwwwmVhp...","..phVvvvvvVhp...",
      ".ppV.VVVVV.Vpp..",".p..oollloo..p..","......oyo.......",".......y........",
    ]),
    25: sprite("별빛 천문대", "Starlight observatory", [
      "...........cV...",".........mmncV..","......Vmmnn.V...","....VvvVnVV.....","...VmcmmVvvV....","..VmccmmmVvvV...",
      "..VmcmnmmVvvV...",".VvvvvvvvvvvvvV.",".VyyyyyyyyyyyyV.",".VwwwwwwwwwmmmV.",".VwVywVVVwVywmV.",".VwVywVyVwVywmV.",
      ".VwwwwVvVwwmmmV.",".VvvvvVvVvvvvvV.","VVVVVVVVVVVVVVVV",
    ]),
  },
} as const;

export function Ornament({ seed, week }: { seed: Seed; week: GiftWeek }) {
  return <g data-ornament={week}>
    {Object.entries(rewards[seed][week].paths).map(([ink, d]) => <path key={ink} fill={colors[ink]} d={d} />)}
  </g>;
}

export function Decorations({ seed, opened, arriving }: { seed: Seed; opened: number; arriving?: GiftWeek }) {
  return <g>
    {giftWeeks.map((week, index) => opened & giftBit(week) ? <g key={week} data-arriving={week === arriving || undefined} transform={`translate(${[16,143,46,114,80][index]} ${[82,82,88,88,83][index]})`}>
      <ellipse rx="13" ry="2" fill="#294026" opacity=".4" />
      <g transform="scale(1.58)"><Ornament seed={seed} week={week} /></g>
    </g> : null)}
  </g>;
}
