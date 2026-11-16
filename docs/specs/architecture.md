# 全体構成と通信

## 対象

cVim は Chrome に Vim 風のキー操作を追加する拡張機能である。リポジトリの `manifest.json` は Manifest V3、拡張機能名 `cVim`、バージョン `1.2.99` を宣言する。ビルドは不要で、ルートディレクトリを展開済み拡張機能として読み込む。

## 実行コンテキスト

| コンテキスト | 入口 | 責務 |
| --- | --- | --- |
| Service Worker | `background_scripts/main.js` | Chrome API 操作、設定、保存、フレーム管理、通信の振り分け |
| ページ内の各フレーム | `manifest.json` の `content_scripts` | キー入力、DOM 操作、ヒント、スクロール、検索 |
| コマンド用フレーム | `cmdline_frame.html` | コマンド入力、補完、検索入力 |
| 設定画面 | `pages/options.html` | cVimrc、CSS、Gist URL の編集と保存 |
| ポップアップ | `pages/popup.html` | 全体の有効状態切り替え、設定画面への移動 |

実行時は ES Modules を使わず、同一コンテキスト内で `Actions`、`Command`、`Mappings`、`RCParser` などのグローバルを共有する。Service Worker と各文書の変数は別々で、設定や操作はメッセージで共有する。

## 読み込み順序

Service Worker は共通ユーティリティとパーサーに続き、クリップボード、ブックマーク、サイト、ファイル、リンク、履歴、アクション、設定、セッション、ポップアップ、更新、サイト別遷移通知、タブ順序、フレーム管理を `importScripts()` で読み込む。

ページへの注入は `document_start`、`all_frames: true` で、次の順に定義される。

1. 全 URL：パーサー、セッション、ユーティリティ、DOM、ヒント、ブックマーク、コマンド、コマンド実行、サイト別キー登録基盤。CSS は `content_scripts/main.css`。
2. `https://speakerdeck.com/*`：`content_scripts/sites/speakerdeck.js`。
3. 全 URL：キー処理、クリップボード、補完、マッピング、検索、カーソル、状態表示、HUD、ビジュアル、スクロール、検索候補、フレーム、通信、はてなブックマーク、ローカル拡張用スクリプト。

`<all_urls>` は注入対象の宣言であり、Chrome が制限するページでの動作を保証するものではない。コマンドフレームと設定画面は HTML の `script` 指定で共通処理を読み込む。サイト別キー処理はコマンドフレームへ読み込まない。

## 通信

- `RUNTIME(action, args, callback)` は `chrome.runtime.sendMessage` を呼ぶ。
- `PORT(action, args)` は `main` という名前の接続ポートへ要求を送る。
- `ECHO(action, args)` は `echoRequest` として、フォーカスのあるページ側への操作を要求する。
- 要求の識別子は主に `action`、ポート応答の識別子は `type`。タブへの単発通知は `action` を使う。

ポート接続時、バックグラウンドは `hello` とフレーム ID を返す。文書側は設定、ブックマーク、QuickMark、セッション名、コマンド履歴、最後の検索、上位サイト、最後の操作を要求する。切断時は再接続と通信の再初期化を試みる。

`Actions` は登録済みの関数名だけを振り分ける。回数指定は 32 ビット整数化して最低 1 に補正する。送信元タブのない要求は `openLinkTab` を除いて処理しない。設定とポップアップには別のメッセージリスナーもある。

## フレーム

バックグラウンドはタブごとにフレーム ID とポート、現在のフォーカス、コマンドフレーム ID を保持する。フレーム切り替えは ID 順に循環し、コマンドフレームを飛ばす。検索とコマンド入力では、入力用フレームと操作対象の文書を分けて通知する。

## インストールと更新

- 初回インストールでは `pages/mappings.html` を新しいタブで開く。
- バージョン変更時は、`changelog` が有効なら `pages/changelog.html` を開く。
- 更新時は読み込み完了済みタブの全フレームを取得し、各 URL に一致する Manifest 定義のファイルを順序どおり集める。
- エラーのあるフレーム、および `http`、`https`、`file`、`ftp` 以外の URL は再注入対象から除く。
- 対象は `documentIds` で指定し、CSS の後に JavaScript を注入する。失敗は警告として出力する。

## 権限と公開資源

宣言されている権限は `tabs`、`history`、`bookmarks`、`storage`、`sessions`、`downloads`、`topSites`、`downloads.shelf`、`clipboardRead`、`clipboardWrite`、`webNavigation`、`activeTab`、`scripting`。`host_permissions` の宣言はない。

外部ページへ公開する資源は `cmdline_frame.html`。拡張ページの CSP は `script-src 'self'; object-src 'self'`。コード内に残る動的実行やネットワーク処理の利用可能性は、[画面と外部連携](ui-integrations.md)を参照する。

## 実装参照

- [manifest.json](../../manifest.json)
- [バックグラウンド入口](../../background_scripts/main.js)
- [要求の振り分け](../../background_scripts/actions.js)
- [文書側の通信](../../content_scripts/messenger.js)
- [フレーム管理](../../background_scripts/frames.js)
- [更新処理](../../background_scripts/update.js)
