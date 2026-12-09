# Cyber Starfighter

静的Webゲーム。HTTPSの静的ホスティングまたは localhost で起動する。

```sh
python -m http.server 8000
```

http://localhost:8000/ を開く。初回はオンラインでゲームを読み込み、必要なら設定からAI僚機を有効化する。モデルの読み込み完了後にオフラインで再起動して確認する。ブラウザによるストレージ削除・容量制限により再取得が必要になる場合がある。AIモデルは Transformers.js の Cache Storage と Service Worker の取得キャッシュを使用する。BluetoothゲームパッドはOSでペアリングする。非標準マッピングは機種依存。スマホの横画面を推奨。ブラウザ実機での動作確認は未実施。
