# 喫煙所表示サービス（Gwangjin Smoking Map）

ソウル市広津区の指定喫煙所・禁煙区域を一つの地図で確認できるWebアプリです。大学のクラウドWebサービスの授業で、4人チームで開発しました。

> 開発当時の成果物です。地図の表示には有効なKakao Maps JavaScriptキーが必要です。掲載データは開発当時のもので、現在の指定区域を保証するものではありません。

## デモ動画

[アプリのデモ動画を見る（YouTube）](https://youtu.be/EqAtdSbbTg8)

## 開発背景・目的

周辺に詳しくない人でも、指定喫煙所と禁煙区域を区別し、指定喫煙所への経路や禁煙区域の情報を確認できるようにすることを目的としました。

## 主な機能

- 指定喫煙所を地図上のマーカーで表示
- 禁煙区域を面積から算出した円で表示（実際の境界線ではなく目安）
- 喫煙所を選択し、Kakao Mapで経路を確認
- 禁煙区域の住所・面積・指定根拠を確認
- 利用者が注意地点を追加・削除（公的な指定区域とは別管理）
- Geolocation APIによる現在地表示、対応端末での方位表示

## 使用技術

| 分類 | 技術 |
| --- | --- |
| フロントエンド | HTML、CSS、JavaScript |
| 地図 | Kakao Maps JavaScript API、Geolocation API、Device Orientation API |
| 通信 | Axios、REST API |
| バックエンド | Node.js、Express.js |
| データ | JSON、SQLite3 |
| リクエスト制限 | express-rate-limit |

## システム構成

```mermaid
flowchart TD
    U["ブラウザー / JavaScript"] <-->|"REST API / Axios"| S["Node.js / Express.js"]
    U --> K["Kakao Maps JavaScript API"]
    S --> J["指定喫煙所・禁煙区域 JSON"]
    S <--> D[("SQLite3：利用者の注意地点")]
```

## 担当範囲 — イ・ジュンヒョク

- JavaScriptとKakao Maps JavaScript APIによる地図画面の実装
- Axiosによる区域データの取得と画面への反映
- 指定喫煙所のマーカー、禁煙区域の円による表示
- サーバー側の実装およびプロジェクト文書の作成への参加

## 工夫した点

### 地点と範囲の視覚的な区別

指定喫煙所はマーカーで、禁煙区域は公開データの面積から半径を計算した円で表示しました。円は区域の広さを理解するための目安です。

### 公開データと利用者の入力を分離

指定喫煙所と禁煙区域はJSONから読み込み、利用者が追加・削除する注意地点はSQLiteに保存しました。地図の初期表示では、3種類のデータを一度のAPIリクエストで取得します。

注意地点の追加・削除には、同一IPから24時間あたり合計3回のリクエスト制限を設けました。

## 主なAPI

| メソッド | パス | 用途 |
| --- | --- | --- |
| GET | /zones | 3種類の区域データをまとめて取得 |
| GET | /smoking-zones | 指定喫煙所を取得 |
| GET | /nonsmoking-zones | 禁煙区域を取得 |
| GET | /enforcement-zones | 注意地点を取得 |
| POST | /enforcement-zones | 注意地点を追加 |
| DELETE | /enforcement-zones/:zoneId | 注意地点を削除 |

## ローカル実行

Node.js、npm、およびKakao Maps JavaScriptキーが必要です。Kakao Developersでローカルのサイトドメイン（http://localhost:3000）を登録してください。

```bash
npm ci
KAKAO_MAPS_JS_KEY=your_javascript_key npm start
```

Windows PowerShellの場合：

```powershell
npm ci
$env:KAKAO_MAPS_JS_KEY = "your_javascript_key"
npm start
```

ブラウザーで http://localhost:3000 を開きます。利用者が登録する注意地点のDB（zones.db）はサーバー起動時に自動作成されます。

公開版には開発時に使用したAPIキー、既存の利用者登録データ、node_modulesを含めていません。地図の表示にはインターネット接続が必要です。

## 注意事項

本アプリは学習用のローカルデモです。注意地点の登録・削除にユーザー認証や所有者によるアクセス制御は実装されていません。インターネット公開運用には追加のセキュリティ対策が必要です。
