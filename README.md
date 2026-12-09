# Cyber Starfighter

静的Webゲーム。HTTPSの静的ホスティングまたは localhost で起動する。

```sh
python -m http.server 8000
```

http://localhost:8000/ を開く。

## AI僚機

- **初期設定はON**。モデル取得が終わっていなくても僚機はルールベースで援護する。
- Transformers.js と MobileBERT (Xenova/mobilebert-uncased-mnli) を起動後に自動ロードし、読み込みが完了したらブラウザ内推論に切り替わる。
- ネットワーク不通・モデルエラー時はゲームを止めず、ルールベースで援護する。「設定・AI僚機・オフライン」からモデルの再取得や僚機のON/OFFが可能。
- ON/OFFは localStorage に保存。既定はON。

## オフライン・コントローラー

初回はオンラインでゲーム本体を読み込み、推論モデルの読み込み完了後にオフラインで動作確認する。Transformers.js の Cache Storage と Service Worker の取得キャッシュを利用する。保存したモデルやライブラリは、ブラウザによるストレージ削除・容量制限で消える場合がある。初回取得前のオフラインでも僚機のルールベース援護は利用可能。

BluetoothゲームパッドはOSでペアリングする。非標準マッピングは機種依存。スマホの横画面を推奨。ブラウザ実機での動作確認は未実施。
