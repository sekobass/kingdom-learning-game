// Hints describe evidence and operations. They never read answer choices or the answer key.
export const table = (headers, rows) => ({ type: "table", headers, rows });
export const flow = (...nodes) => ({ type: "flow", nodes });
export const timeline = (...nodes) => ({ type: "timeline", nodes });
export const paths = (...rows) => ({ type: "paths", rows });
export const bars = (unit, rows) => ({ type: "bars", unit, rows });
export const segment = (total, pieces, unit) => ({
  type: "segment",
  total,
  pieces,
  unit,
});
export const groups = (count, each, unit) => ({
  type: "groups",
  count,
  each,
  unit,
});
export const quantity = (unit, ...rows) =>
  rows.map(([name, n]) => [name, n + unit]);
export const math = (facts, diagram, ...steps) => ({
  facts,
  diagram,
  steps: steps.map(([text, formula]) => ({ text, formula })),
});
export const reason = (facts, diagram, ...steps) => ({
  facts,
  diagram,
  steps: steps.map((text) => ({ text })),
});
const records = (...rows) => table(["記録", "内容"], rows);
const check = (...rows) => table(["確かめる条件", "書きこむ内容"], rows);
const numbered = (values, unit) =>
  values.map((n, i) => [`候補 ${i + 1}`, n + unit]);

export function readStory(body) {
  const story = body.split("\n").at(-1);
  const sentences = story.match(/[^。！？]+[。！？]?/g) ?? [];
  return {
    story,
    sentences: sentences.map((s) => s.trim()),
    numbers: (story.match(/\d+/g) ?? []).map(Number),
    quotes: [...story.matchAll(/([^。]+?)「([^」]+)」/g)].map(
      ([, name, quote]) => [name.trim(), quote],
    ),
  };
}
const listed = (sentences, labels) =>
  labels.map((name, index) => [name, sentences[index]]);

export const plans = [
  [
    ({ numbers: [count, , each, stock] }) =>
      math(
        quantity("枚", ["1軒に必要な板", each], ["倉にある板", stock]).concat([
          ["小屋の数", count + "軒"],
        ]),
        groups(count, each, "枚"),
        ["全部の小屋に使う板を求めます。", `${count} × ${each} ＝ □（枚）`],
        ["全部の必要数から、倉の板を引きます。", `□ − ${stock} ＝ □（枚）`],
      ),
    ({ sentences: s }) => {
      const facts = listed(s, [
        "運ぶ条件",
        "門の記録①",
        "門の記録②",
        "門の記録③",
        "門の記録④",
      ]);
      const [load] = s[0].match(/\d+/);
      return reason(
        facts,
        table(
          ["門", "開く時刻", "箱数の条件"],
          [
            [s[1].slice(0, 2), "朝から", load + "箱まで"],
            [s[2].slice(0, 2), "夕方から", "記載なし"],
            [s[3].slice(0, 2), "朝から", s[3].match(/\d+/)[0] + "箱まで"],
            [s[4].slice(0, 2), "終日閉門", "通れない"],
          ],
        ),
        "朝に使えない門を外します。",
        "残った門のうち、箱数の上限が足りる門を探します。",
      );
    },
    ({ sentences: s }) =>
      reason(
        listed(s, ["できる件数", "作業①", "作業②", "作業③", "作業④"]),
        table(
          ["作業", "期限", "今の条件"],
          [
            [s[1].split("は今日")[0], "今日", "材料あり"],
            [s[2].split("は明日")[0], "明日", "—"],
            [s[3].split("も今日")[0], "今日だった", "材料は明日・延期"],
            [s[4].split("は来週")[0], "来週", "—"],
          ],
        ),
        "延期が決まった作業を外します。",
        "今日できる作業を期限が近い順に比べます。",
      ),
    ({ sentences: s, story }) => {
      const [before, after, stable] = story.includes("水門")
        ? ["畑に水が届かなかった", "畑に水が届いた", "雨・井戸・畑の広さ"]
        : story.includes("かまど")
          ? ["ふだんのかまど", "昨日はかまどが冷えた", "火を入れる時刻・風向き"]
          : story.includes("ぬかるみ")
            ? [
                "ぬかるみにはまっていた",
                "荷車がはまらなくなった",
                "運び手・車輪・雨の量",
              ]
            : [
                "紙の札の様子を比べる",
                "紙の札が落ちなかった",
                "風の強さ・箱の数・ひも",
              ];
      return reason(
        s.map((text, i) => [`記録 ${i + 1}`, text]),
        paths([before, "途中で変わったこと □", after], [stable, "前と同じ"]),
        "前と同じだったことに印をつけます。",
        "結果が変わる前に変わったことを探します。",
      );
    },
    ({ numbers: [count, , , a, fa, , b, fb, , c, fc, , d, fd] }) => {
      const shops = [
        ["広場の店", a, fa],
        ["川辺の店", b, fb],
        ["丘の店", c, fc],
        ["街道の店", d, fd],
      ];
      return math(
        [
          ["買う箱", count + "個"],
          ...shops.map(([name, unit, fee]) => [
            name,
            `1個${unit}枚・運び代${fee}枚`,
          ]),
        ],
        table(
          ["店", "箱代", "運び代"],
          shops.map(([name, unit, fee]) => [
            name,
            `${count} × ${unit}`,
            fee + "枚",
          ]),
        ),
        ...shops.map(([name, unit, fee]) => [
          name + "の合計",
          `${count} × ${unit} ＋ ${fee} ＝ □（枚）`,
        ]),
        ["合計がいちばん小さい店を選びます。"],
      );
    },
  ],
  [
    ({ sentences: s }) =>
      reason(
        listed(s, ["村の決まり", "今日まで", "明日・来週"]),
        timeline("今日｜同じ締切を比べる", "明日", "来週"),
        "まず期限がいちばん早い作業だけにします。",
        "同じ期限の作業では、生活に必ず使うものを優先します。",
      ),
    ({ numbers: [total, , limit] }) =>
      math(
        quantity("箱", ["全体", total], ["1回の上限", limit]),
        { ...groups(Math.floor(total / limit), limit, "箱"), remainder: true },
        [
          "満載の荷車が何台分か、余りも出します。",
          `${total} ÷ ${limit} ＝ □ あまり □`,
        ],
        ["余りがあれば、その箱のためにもう1回を数えます。"],
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["必須", "希望", "場所①", "場所②", "場所③", "場所④"]),
        check(["屋根", "必須"], ["荷車", "必須"], ["景色", "希望"]),
        "屋根がない場所を外します。",
        "残った場所で荷車が入れるかを確かめます。",
      ),
    ({ numbers: [start, prep, work] }) =>
      math(
        [
          ["開始", start + "時"],
          ["下準備", prep + "時間"],
          ["組み立て", work + "時間"],
        ],
        timeline(
          start + "時に開始",
          prep + "時間｜下準備",
          work + "時間｜組み立て",
          "完成時刻 □",
        ),
        [
          "開始時刻に、完成までの時間だけを足します。",
          `${start} ＋ ${prep} ＋ ${work} ＝ □（時）`,
        ],
      ),
    ({ numbers: [stock, reserve, out] }) =>
      math(
        quantity(
          "箱",
          ["倉にある", stock],
          ["明日の予備", reserve],
          ["今日の配達", out],
        ),
        segment(
          stock,
          [
            ["予備", reserve],
            ["配達", out],
          ],
          "箱",
        ),
        [
          "在庫から、予備と配達を取り分けます。",
          `${stock} − ${reserve} − ${out} ＝ □（箱）`,
        ],
      ),
  ],
  [
    ({ numbers: [, a, fee, , b] }) =>
      math(
        [
          ["甲の店", `1箱${a}枚、注文代${fee}枚`],
          ["乙の店", `1箱${b}枚、注文代なし`],
        ],
        table(
          ["店", "箱数に応じて増える代金", "注文1回の追加"],
          [
            ["甲", `${a} × 箱数`, fee + "枚"],
            ["乙", `${b} × 箱数`, "なし"],
          ],
        ),
        ["1箱買うごとの値段の差を出します。", `${b} − ${a} ＝ □（枚）`],
        [
          "箱数を増やし、差の合計が注文代を初めて上回るところを探します。",
          `□（箱数） × （${b} − ${a}） ＞ ${fee}`,
        ],
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["書いてあること", "承認に必要なこと", "参考の記録"]),
        records(
          ["確認済み", "期限・担当者・予定場所"],
          ["参考", "祭りの参加人数・旗の色"],
          ["承認に必要で未確認", "□"],
        ),
        "承認の条件を確認します。",
        "計画書にある項目と参考の記録を外します。",
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["通常", "例外", "今"]),
        flow("日暮れ後", "今日中に必要な品？", "受付票あり？", "通せるか □"),
        "日暮れ後に使える例外だけにしぼります。",
        "品物と受付票の両方を確認します。",
      ),
    ({ numbers: [need, ...space] }) =>
      math(
        [["しまう数", need + "個"], ...numbered(space, "個分")],
        bars("個分", [
          ["必要な空き", need],
          ...space.map((n, i) => [`倉 ${i + 1}`, n]),
        ]),
        ["必要数より小さい倉を外します。"],
        ...space.map((n, i) => [
          `倉 ${i + 1} に全部入るなら、余りを計算します。`,
          `${n} − ${need} ＝ □`,
        ]),
        ["入る倉のうち、余りが一番小さいものにします。"],
      ),
    ({ numbers: [min, max, ...pack] }) =>
      reason(
        [
          ["最低数", min + "箱"],
          ["車の上限", max + "箱"],
          ...["丁", "甲", "乙", "丙"].map((x, i) => [x, pack[i] + "箱"]),
        ],
        table(
          ["少なすぎる", "選べる範囲", "多すぎる"],
          [[min + "箱未満", `${min}箱以上・${max}箱以下`, max + "箱より多い"]],
        ),
        "最低数より少ない組を外します。",
        "荷車の上限を超える組も外します。",
      ),
  ],
  [
    ({ sentences: s }) =>
      reason(
        listed(s, ["板を切る条件", "組み立てと仕上げ"]),
        paths(
          ["乾いた板", "切る準備ができる"],
          ["切った板", "組む材料になる"],
          ["組んだもの", "仕上げの対象になる"],
        ),
        "それぞれの作業に、何が先に必要かを確かめます。",
        "選択肢を左から読み、前提がまだない作業があれば外します。",
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["水門より手前", "水門を開けた後", "水門から先"]),
        flow(
          "水がある手前",
          "水門",
          "すぐ先の網",
          "割れ目のない水路",
          s[1].match(/ても(.+)には水/)[1],
        ),
        "水がある場所から順に進みます。",
        "水が通れなくなる最初の場所を調べます。",
      ),
    ({ numbers: [start, , board, nails, finish] }) =>
      math(
        [
          ["開始", start + "時"],
          ["板切り", board + "時間"],
          ["くぎ", nails + "時間"],
          ["組み立て", finish + "時間"],
        ],
        paths(
          [start + "時", `板切り ${board}時間`, "両方を待つ"],
          [start + "時", `くぎ ${nails}時間`, "両方を待つ"],
          ["両方の完了", `組み立て ${finish}時間`, "完成 □"],
        ),
        [
          "両方がそろうまで、長い方の時間を使います。",
          `${start} ＋ 大きい方（${board}、${nails}） ＝ □`,
        ],
        ["その時刻に組み立ての時間を足します。", `□ ＋ ${finish} ＝ □（時）`],
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["雨よけと夜の記録", "変化しなかったもの"]),
        paths(
          ["雨よけを張る", "雨の中で確かめた結果 □"],
          ["苗の数・高さ", "前の日と同じ"],
        ),
        "雨の中で確かめたことを探します。",
        "数・高さなど、変わらなかったものを外します。",
      ),
    ({ numbers: [start, wait, river, out] }) =>
      math(
        [
          ["出発予定", start + "時"],
          ["水が下がるまで", wait + "時間"],
          ["船", river + "時間"],
          ["荷下ろし", out + "時間"],
        ],
        timeline(
          start + "時｜予定",
          `${wait}時間待つ`,
          `${river}時間で対岸`,
          `${out}時間で荷下ろし`,
        ),
        [
          "予定の時刻から、待ち時間も入れて数えます。",
          `${start} ＋ ${wait} ＋ ${river} ＋ ${out} ＝ □（時）`,
        ],
      ),
  ],
  [
    ({ quotes: q }) =>
      reason(
        q,
        check(
          ["荷物を受け取る時刻", "農民の話"],
          ["荷車を使えるか", "船頭・大工・案内人の話と照合"],
        ),
        "朝に使えない経路を外します。",
        "手運びだけの道を外し、荷車でまとめて運べる経路を探します。",
      ),
    ({ quotes: q }) =>
      reason(
        q,
        timeline(
          "朝｜工事の予定",
          "昼｜大工から修理の報告",
          "昼｜門番から車の入口",
          "昼すぎ｜判断 □",
        ),
        "朝の予定のまま決めず、昼に変わったことを確認します。",
        "荷車専用の決まりを最新の状態に当てはめます。",
      ),
    ({ numbers: [stock, seed, cook] }) =>
      math(
        quantity(
          "箱",
          ["倉番の在庫", stock],
          ["農民の予約", seed],
          ["料理人の予約", cook],
        ),
        bars("箱", [
          ["全部", stock],
          ["種", seed],
          ["料理", cook],
        ]),
        [
          "別々の予約を両方取り分けます。",
          `${stock} − ${seed} − ${cook} ＝ □（箱）`,
        ],
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["一致した項目", "食い違い", "調べる時期"]),
        records(
          ["案内人・倉番で一致", "担当者・持ち物・届け先の人の名前"],
          ["違う記録", "再確認する項目 □"],
        ),
        "一致する欄には確認済みの印をつけます。",
        "準備する前に、両者の記録が違う欄を確認します。",
      ),
    ({ numbers: [start, duration, merchant, farmer] }) =>
      math(
        [
          ["大工", `${start}時から${duration}時間`],
          ["商人", merchant + "時から"],
          ["農民", farmer + "時まで"],
        ],
        table(
          ["人", "始まり", "終わり"],
          [
            ["大工", start + "時", `${start} ＋ ${duration}`],
            ["商人", merchant + "時", "—"],
            ["農民", "—", farmer + "時"],
          ],
        ),
        [
          "大工が空いている最後の時刻を求めます。",
          `${start} ＋ ${duration} ＝ □（時）`,
        ],
        ["商人が来られる時刻以降で、農民も来られる時刻を重ねます。"],
      ),
  ],
  [
    ({ numbers: [total, homes, each, reserve] }) =>
      math(
        quantity(
          "箱",
          ["在庫", total],
          ["1軒に届ける", each],
          ["見舞い用", reserve],
        ).concat([["届け先", homes + "軒"]]),
        groups(homes, each, "箱"),
        ["配達の合計を出します。", `${homes} × ${each} ＝ □（箱）`],
        [
          "在庫から配達と見舞い用を引きます。",
          `${total} − □ − ${reserve} ＝ □（箱）`,
        ],
      ),
    ({ numbers: [small, large, wheat, beans] }) =>
      reason(
        quantity(
          "箱",
          ["小さい車の上限", small],
          ["大きい車の上限", large],
          ["小麦", wheat],
          ["豆", beans],
        ),
        table(
          ["品物", "小さい車", "大きい車"],
          [
            [
              "小麦 " + wheat + "箱",
              "上限 " + small + "箱",
              "上限 " + large + "箱",
            ],
            [
              "豆 " + beans + "箱",
              "上限 " + small + "箱",
              "上限 " + large + "箱",
            ],
          ],
        ),
        "品物ごとに、箱数が入る車を確かめます。",
        "分けたり混ぜたりせずに積めるよう、使える車が少ない品物を先に置きます。",
      ),
    ({ numbers: [cash, boxes, , price, , tool] }) =>
      math(
        [
          ["手持ち", cash + "枚"],
          ["売る箱", boxes + "個"],
          ["箱1個の売値", price + "枚"],
          ["道具1組", tool + "枚"],
        ],
        flow(
          boxes + "個を売る",
          "売上 □",
          cash + "枚を足す",
          tool + "枚ずつ使う",
        ),
        [
          "売上と手持ちを合わせます。",
          `${cash} ＋ ${boxes} × ${price} ＝ □（枚）`,
        ],
        [
          "予算から買える組を数えます。余りは1組にはなりません。",
          `□ ÷ ${tool} ＝ □ あまり □`,
        ],
      ),
    ({ numbers: [stock, east, west, ...packs] }) =>
      math(
        quantity(
          "袋",
          ["在庫", stock],
          ["東畑", east],
          ["西畑", west],
          ["売っている包み①", packs[0]],
          ["売っている包み②", packs[1]],
          ["売っている包み③", packs[2]],
          ["売っている包み④", packs[3]],
        ),
        bars("袋", [
          ["在庫", stock],
          ["東畑", east],
          ["西畑", west],
        ]),
        [
          "両方の畑に必要な量と在庫を比べます。",
          `${east} ＋ ${west} − ${stock} ＝ □（袋）`,
        ],
        ["不足を満たす包みの中から、いちばん小さいものを選びます。"],
      ),
    ({ numbers: [morning, first, rest, last] }) =>
      math(
        quantity(
          "箱",
          ["朝", morning],
          ["午前の配達", first],
          ["昼の入荷", rest],
          ["午後の配達", last],
        ),
        timeline(
          "朝 " + morning + "箱",
          "午前 −" + first + "箱",
          "昼 ＋" + rest + "箱",
          "午後 −" + last + "箱",
        ),
        [
          "時刻の順に在庫を変えていきます。",
          `${morning} − ${first} ＋ ${rest} − ${last} ＝ □（箱）`,
        ],
      ),
  ],
  [
    ({ numbers: [need, , a, b, c, d] }) =>
      reason(
        [["必要な条件", `屋根・${need}箱以上・朝に開店`]],
        table(
          ["店", "屋根", "空き", "開店"],
          [
            ["甲", "あり", a + "箱", "夕方"],
            ["乙", "なし", b + "箱", "朝"],
            ["丙", "あり", c + "箱", "朝"],
            ["丁", "あり", d + "箱", "朝"],
          ],
        ),
        "屋根と開店時刻を確認します。",
        "残った店に必要な箱が全部入るか調べます。",
      ),
    ({ sentences: s, story }) => {
      const [, reader, guide] = story.match(
        /([^。は]+)は図面を読め、([^。は]+)は道具を説明/,
      );
      return reason(
        listed(s, ["説明を聞く人", "午前の候補", "ほかの候補", "役割の決まり"]),
        table(
          ["人", "役割", "時刻"],
          [
            [reader, "図面", "午前"],
            [guide, "道具", "午前"],
            ["カイ", "図面", "午後だけ"],
            ["ソラ", "どちらもできない", "午前"],
          ],
        ),
        "午前に来られる人にしぼります。",
        "その中で図面と道具の役割を別々の人に割り当てます。",
      );
    },
    ({ numbers: [cap, budget, ...values] }) =>
      math(
        [
          ["箱数の上限", cap + "箱"],
          ["予算", budget + "枚"],
        ],
        table(
          ["計画", "箱数", "費用"],
          ["甲", "乙", "丙", "丁"].map((name, i) => [
            name,
            values[i * 2] + "箱",
            values[i * 2 + 1] + "枚",
          ]),
        ),
        [
          "箱数を上限と、金貨を予算と比べます。",
          `□（箱数） ≤ ${cap}、□（費用） ≤ ${budget}`,
        ],
        ["両方を満たす計画の中で、箱数が最も多いものを探します。"],
      ),
    ({ numbers: [limit, a, b, c, d] }) =>
      reason(
        [
          ["制限時間", limit + "分"],
          ["通れない所", "川・階段"],
        ],
        table(
          ["道", "時間", "通る所"],
          [
            ["甲", a + "分", "橋"],
            ["乙", b + "分", "階段"],
            ["丙", c + "分", "平らな道"],
            ["丁", d + "分", "川・階段なし"],
          ],
        ),
        "川を渡る道と、荷車で通れない階段の道を外します。",
        "残った道が制限時間内かを調べます。",
      ),
    ({ numbers: [door, last] }) =>
      reason(
        [
          ["受付", door + "時より前"],
          ["受け取り", "受付の後"],
          ["飾り付け", last + "時まで"],
        ],
        timeline(
          `受付｜${door}時より前`,
          "荷物を受け取る",
          `飾り付け｜${last}時まで`,
        ),
        "受付は「より前」なので締切ちょうどを外します。",
        "受付、受け取り、飾り付けの順と、最後の締切を確かめます。",
      ),
  ],
  [
    ({ story, sentences: s }) => {
      const [, a, b, c] = story.match(
        /。([^。]+)は北には行きません。([^。]+)は北にも東にも行きません。残る人は([^。]+)です/,
      );
      return reason(
        listed(s, ["行き先の決まり", "一人目", "二人目", "三人目"]),
        table(
          ["人", "北", "東", "西"],
          [
            [a, "×", "□", "□"],
            [b, "×", "×", "□"],
            [c, "□", "□", "□"],
          ],
        ),
        "行けない方向に×をつけ、候補が一つの人から行き先を決めます。",
        "1方向に一人なので、決まった方向を他の人の欄から外します。",
      );
    },
    ({ sentences: s }) =>
      reason(
        listed(s, ["必ず起こること", "雨や土の様子", "見つかった証拠"]),
        paths(
          ["外に出ると仮定", "足あとが残るはず", "実際の土と照合"],
          ["雨や人の手", "足あとを消せたか確認"],
        ),
        "もし外に出たら何が残るかを思い出します。",
        "その証拠がなくなった可能性と、今の土の様子を確認します。",
      ),
    ({ sentences: s }) =>
      reason(
        listed(s, ["印をつける規則", "今見えるもの"]),
        paths(["配達済み", "丸い印"], ["点検済みで未配達", "丸い印"]),
        "丸い印を付ける場合を両方数えます。",
        "印だけでどちらか一方に絞れるかを考えます。",
      ),
    ({ numbers: [start, out, end] }) =>
      math(
        quantity("箱", ["朝", start], ["出ていった", out], ["昼", end]),
        timeline(
          start + "箱｜朝",
          "−" + out + "箱｜運び出し",
          "＋ □箱｜入荷",
          end + "箱｜昼",
        ),
        [
          "入荷がなかったとした場合を求めます。",
          `${start} − ${out} ＝ □（箱）`,
        ],
        ["昼の記録との違いが入荷分です。", `${end} − □ ＝ □（箱）`],
      ),
    ({ story, sentences: s }) => {
      const [, a, b, c, d] = story.match(
        /。([^。は]+)は([^。よ]+)より多く、[^。は]+は([^。よ]+)より多いです。([^。は]+)は/,
      );
      return reason(
        listed(s, ["比べる量", "最初の比較", "最後の比較"]),
        table(
          ["比べる組", "多い・少ない"],
          [
            [`${a} ／ ${b}`, "本文と照らし合わせる"],
            [`${b} ／ ${c}`, "本文と照らし合わせる"],
            [`${d} ／ ${c}`, "本文と照らし合わせる"],
          ],
        ),
        "比較ごとに、多い側が前になるように並べます。",
        "共通する場所でつなぎ、多い方から位置を数えます。",
      );
    },
  ],
  [
    ({ sentences: s }) =>
      reason(
        listed(s, ["置き方", "決まっている場所", "すぐ右の札", "さらに右の札"]),
        table(
          ["左 → 右", "1番", "2番", "3番", "4番"],
          [["札", s[1].split("は")[0], "□", "□", "□"]],
        ),
        "先に決まっている札を置きます。",
        "となりの二枚をひと続きにし、さらに右にも札の場所を残します。",
      ),
    ({ numbers: [open, close, work] }) =>
      reason(
        [
          ["通常", `朝${open}時〜夕方${close}時`],
          ["工事", `${work}時〜正午は閉門`],
          ["今日", "工事日"],
        ],
        timeline(
          `朝${open}時｜通常開門`,
          `${work}時｜工事で閉門`,
          "正午｜工事終了",
          `夕方${close}時｜通常閉門`,
        ),
        "通常の開門時間に入らない候補を外します。",
        "工事による閉門時間にかかる候補も外します。",
      ),
    ({ sentences: s, story }) => {
      const [, a, b, c] = story.match(
        /午前ができるのは([^と]+)と([^、]+)、午後ができるのは[^と]+と([^。]+)。/,
      );
      return reason(
        listed(s, ["当番の決まり", "時間帯ごとの候補", "別の予定"]),
        table(
          ["時間帯", "始めの候補", "予定を確認した後"],
          [
            ["午前", a + "・" + b, "□"],
            ["午後", a + "・" + c, "□"],
          ],
        ),
        "別の予定が入った人を候補から外します。",
        "担当者を一人決めたら、同じ人をもう一方の候補から外します。",
      );
    },
    ({ story }) => {
      const [a, b, c] = [...story.matchAll(/「([^」]+)」/g)].map(([, q]) => q);
      return reason(
        [
          ["正しい報告①", a],
          ["正しい報告②", b],
          ["間違いの報告", c],
        ],
        check(
          ["正しい報告①", "当てはまる場所だけ残す"],
          ["正しい報告②", "発言と矛盾する場所を外す"],
          ["間違いの報告", "残った場所と矛盾がないか"],
        ),
        "正しい報告を両方満たす場所を探します。",
        "残った場所で、間違いだと言われた発言が成り立たないことを確認します。",
      );
    },
    ({ numbers: [total, seen, repair] }) =>
      reason(
        quantity(
          "台",
          ["数えた", total],
          ["点検した", seen],
          ["点検で修理が必要", repair],
        ),
        paths(
          [
            `全体 ${total}台`,
            `点検済み ${seen}台`,
            `修理が必要と確認 ${repair}台`,
          ],
          [`全体 ${total}台`, "未点検", "修理の要否は未確認"],
        ),
        "点検で分かった台数を最低限として考えます。",
        "未点検の車の状態まで決めてしまっている選択肢を外します。",
      ),
  ],
  [
    ({ numbers: [, , , capacity, a, b, stock] }) =>
      math(
        quantity(
          "箱",
          ["1便の上限", capacity],
          ["村Aの注文", a],
          ["村Bの注文", b],
          ["在庫", stock],
        ),
        table(
          ["便・締切", "条件"],
          [
            ["朝・午後", "各1便・1か所まで"],
            ["村A", "昼まで"],
            ["村B", "夕方まで"],
          ],
        ),
        [
          "注文の合計が在庫内か確かめます。",
          `${a} ＋ ${b} ＝ □（箱） ≤ ${stock}`,
        ],
        [
          "村ごとに、1便の上限と比べます。□に比べた結果の記号を入れます。",
          `${a} □ ${capacity}、${b} □ ${capacity}`,
        ],
        ["締切が早い方の便を先に考えます。"],
      ),
    ({ numbers: [stock, out, seed, price, extra, cash, event] }) =>
      math(
        quantity(
          "箱",
          ["朝の在庫", stock],
          ["午前に届ける", out],
          ["種用", seed],
          ["昼に買える数", extra],
          ["祭りに必要", event],
        ).concat([
          ["昼の代金", price + "枚"],
          ["金貨", cash + "枚"],
        ]),
        timeline(
          stock + "箱｜朝",
          `午前 −${out}箱`,
          `種用に${seed}箱`,
          `昼は${extra}箱買える`,
          `夕方までに${event}箱`,
        ),
        [
          "配達と種に使った後を求めます。",
          `${stock} − ${out} − ${seed} ＝ □（箱）`,
        ],
        ["必要なら、昼に買った場合も調べます。", `□ ＋ ${extra} ＝ □（箱）`],
        ["祭りの必要数と比べます。"],
      ),
    ({ numbers: [start, board, , paint, finish] }) =>
      math(
        [
          ["開始", start + "時"],
          ["板切り・台を使う", board + "時間"],
          ["塗料・別の場所", paint + "時間"],
          ["仕上げ・台を使う", finish + "時間"],
        ],
        paths(
          [start + "時", `板切り ${board}時間`, "両方の完了が必要"],
          [start + "時", `塗料 ${paint}時間`, "両方の完了が必要"],
          ["台が空いてから", `仕上げ ${finish}時間`, "完成 □"],
        ),
        ["台が必要な作業と、別の場所で進む作業を区別します。"],
        [
          "候補の計画ごとに、準備がそろった時刻を使います。",
          `□ ＋ ${finish} ＝ □（時）`,
        ],
      ),
    ({ numbers: [cash, reserve, min, ...values] }) =>
      math(
        [
          ["持っている金貨", cash + "枚"],
          ["明日の予備", reserve + "枚"],
          ["必要な食料", min + "箱以上・夕方まで"],
        ],
        table(
          ["計画", "費用", "食料", "時刻"],
          ["甲", "乙", "丙", "丁"].map((name, i) => [
            name,
            values[i * 2] + "枚",
            values[i * 2 + 1] + "箱",
            ["本文に記載なし", "夕方", "本文に記載なし", "翌朝"][i],
          ]),
        ),
        [
          "予備をよけた後、今日使える金額を計算します。",
          `${cash} − ${reserve} ＝ □（枚）`,
        ],
        ["金額、食料の数、時刻を順に照合します。"],
      ),
    ({ numbers: [stock, noon, sun, rain, reserve, buy] }) =>
      math(
        quantity(
          "箱",
          ["朝の在庫", stock],
          ["昼の予約", noon],
          ["晴れの注文", sun],
          ["雨の注文", rain],
          ["夜の予備", reserve],
          ["昼の仕入れ", buy],
        ),
        paths(
          [
            `昼に予約を渡す`,
            `晴れ：${sun}箱 ＋ 予備${reserve}箱`,
            "不足を確認",
          ],
          [`昼に予約を渡す`, `雨：${rain}箱 ＋ 予備${reserve}箱`, "不足を確認"],
        ),
        [
          "昼に予約を渡した後の在庫を求めます。",
          `${stock} − ${noon} ＝ □（箱）`,
        ],
        [
          "天気ごとに、注文と予備を合計します。",
          `晴れ ${sun} ＋ ${reserve} ＝ □ ／ 雨 ${rain} ＋ ${reserve} ＝ □`,
        ],
        ["在庫と比べ、足りない場合にだけ仕入れを考えます。"],
      ),
  ],
];
