# 台湾おすすめマップ

スマホ向け・閲覧専用の静的サイト（HTML/CSS/JS のみ。ビルド・バックエンド不要）。

## 起動

```
cd /Users/muimui/pmhub-work/taiwan-app
python3 -m http.server 4173 --bind 127.0.0.1
```

ブラウザで http://127.0.0.1:4173/ を開く。`file://` では fetch が動かないので必ずサーバー経由。

## 構成

- `index.html` 画面の骨組み（Leaflet は unpkg の CDN）
- `style.css` パステル調のスタイル（スマホ縦画面優先）
- `app.js` 読込・絞り込み・一覧・地図・下から出るカード
- `data/places.json` 本番データ（別担当が作成）。無ければ `data/places.sample.json`（動作確認用10件）を読む
- 地図タイル: OpenStreetMap 標準タイル（API キー不要）。重なるピンは Leaflet.markercluster でまとめる

## データ形式

`[{id,name,name_zh,category,area,lat,lng,stars,stars_provisional,memo,gmaps_url,visited}]`
- カテゴリの絵文字: ごはん🍜 / 小籠包🥟 / タピオカ・ドリンク🧋 / 観光🏯 / カフェ☕ / 夜市🏮 / その他📍
- ピンは★が高いほど大きく、色が変わる。仮の★は点線の縁＋「仮」タグ
- `gmaps_url` が無ければ緯度経度から Google Maps リンクを作る

## 機能

一覧（★の高い順）／カテゴリ・エリア・★下限で絞り込み／地図⇄一覧切替／ピンをタップで下からカード／台湾・台北・九份へ寄るボタン／空・読込失敗の表示

## 特集ページ（data/features/）

`#feature=<id>` で開く。一覧画面の上に特集カードが並ぶ。特集を足す手順: `data/features/<id>.json` を作り、`data/features/index.json` に1行足すだけ（コードは触らない）。

- `index.json`: `[{id,title,icon,subtitle}]`（カードの並び順）
- `<id>.json`: `{id,title,subtitle,icon,area,center:[lat,lng],zoom,updated,lead,sections,pins,lines,refs,photos}`
  - `sections`: `[{title,body}]`。body は簡単な Markdown（`- ` 箇条書き・`**太字**`・`[文字](https://…)` のみ）。最初の見出しだけ開いた状態
  - `pins`: `[{name,name_zh,icon,lat,lng,note,gmaps_url}]`。並び順が番号。lat/lng が null のピンは地図に出ず、場所の一覧にだけ出る。`gmaps_url` が無ければ中国語名で Google マップ検索リンクを作る
  - `lines`（任意）: `[{name,color,coords:[[lat,lng],…]}]` 破線で描く（猫空ロープウェイは OSM の aerialway から取得）
  - `refs`: `[{title,url}]`
  - `photos`: `[{src,caption,credit,license,source_url}]`。ライセンスが明確（CC BY / CC BY-SA / CC0 / PD）な Wikimedia Commons の画像だけ。`data/features/img/` に幅800px程度で置く
