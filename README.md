# Muimui愛的台灣地圖

台湾へ行く友達のための、おすすめ店と回り方の地図。スマホ向け・閲覧専用の静的サイト（HTML / CSS / JS のみ。ビルド・バックエンド不要）。

公開: https://worried6161hobby.github.io/taiwan-osusume/

## 起動

```
python3 -m http.server 4180 --bind 127.0.0.1
```

ブラウザで http://127.0.0.1:4180/ を開く。`file://` では fetch が動かないので、必ずサーバー経由。

## 構成

- `index.html` 画面の骨組み。Leaflet・MapLibre は unpkg の CDN、題字のフォントは Google Fonts（使う字だけを取る）
- `style.css` 色・余白・文字のトークンと全画面のスタイル
- `app.js` 読み込み・一覧・地図・さがす・食べたい・ガイド・特集
- `icons/` Lucide の線アイコン（ISC。`icons/LICENSE.txt`）
- `data/` 内容（`places.json`・`dishes.json`・`guide.json`・`search_dict.json`・`spot_stories.json`・`spots.json`・`metro.geojson`・`features/`）

## 特集ページ

`#feature=<id>` で開く。足す手順は `data/features/<id>.json` を作り、`data/features/index.json` に1行足すだけ（コードは触らない）。

- 地図の型: `{id,title,title_zh,subtitle,center,zoom,updated,sections,pins,lines,refs,photos}`。`sections` の body は簡単な Markdown（`- ` 箇条書き・`**太字**`・`[文字](URL)`・`> ` で始まる行は書き手の声の引用）
- フレーズの型: `{id,type:'phrases',title,title_zh,subtitle,updated,sections:[{title,phrases:[{zh,pinyin,kana,ja,note}]}]}`。読み上げは端末の中国語の声がある時だけボタンが出る

## 地図・写真

- 地図: OpenFreeMap（淡い地図）。読めない時は OpenStreetMap の標準タイル
- 特集の写真は Wikimedia Commons。作者とライセンスを図の下に表示
