# 画面と外部連携

## コマンド入力画面

ページにコマンド用 iframe を配置し、`cmdline_frame.html` で共通スクリプトを読み込む。`cmdline_frame.js` は `window.isCommandFrame = true` を設定する。入力欄、モード記号、補完候補、状態表示は `Command` が DOM を生成する。

`barposition` が `bottom` なら画面下、それ以外は上に配置する。ページから入力を始めると、フォーカス元のフレームを記録し、コマンドフレームへ通知する。検索処理は元の文書で実行する。配色には元ページの `color-scheme` を渡す。

HUD はモードや検索件数などの短い通知、Status は操作結果やエラーなどの状態表示に使う。`hud` を無効にする設定通知では既存 HUD を隠す処理もある。

## 設定画面

`pages/options.html` に次の項目がある。

| 項目 | 動作 |
| --- | --- |
| cVimrc | 通常の textarea で設定テキストを編集し、入力に合わせて高さを調整する |
| CSS | CodeMirror で `COMMANDBARCSS` を編集する |
| Normal / Vim | CSS エディターのキーマップを切り替える |
| Gist URL と Sync | URL から設定本文を取得し、cVimrc 欄へ入れる |
| Save | 既定設定に解析結果と CSS、Gist URL を合わせて保存し、接続文書へ送る |
| Reset | 確認ダイアログ後、編集内容を既定設定へ戻す。永続保存は Save で行う |
| Clear | コマンド入力履歴を消す |
| Help / Changelog | 同梱の説明・変更履歴ページを開く |

保存処理は、解析失敗時もエラーを表示した後に保存処理へ進む。その場合、解析結果をマージせず、既定値と CSS、Gist URL などで構成した設定を送る。`localconfig` とパスが以前と同じ場合にも警告するが、そこで処理を中断する `return` はない。

HTML は `../content_scripts/hateb.js.js` を参照しているが、そのファイルは存在しない。実ファイルは `hateb.js` である。仕様書作成ではこの参照を修正しない。

## ポップアップと有効状態

ポップアップの表示項目は `Enable cVim` / `Disable cVim` と設定画面へのリンク。起動時にバックグラウンドの `Popup.active` を読み、切り替えると全タブへ有効状態のトグルを通知し、アイコンを更新する。

バックグラウンドには単一タブの切り替えと、現在サイトのブラックリスト切り替えもある。Manifest の Chrome コマンドから利用する経路を持つ。全体状態は初期値 `true` のメモリー上の値である。

## Chrome のショートカット

Manifest は次のコマンド名を登録する。`suggested_key` はなく、キーの割り当て自体は宣言していない。

`nextTab`、`previousTab`、`togglecVim`、`toggleBlacklisted`、`nextCompletionResult`、`deleteBackWord`、`closeTab`、`reloadTab`、`newTab`、`restartcVim`、`viewSource`。

これはページ内の `Mappings.defaults` とは別の経路である。`nextCompletionResult` は `cncpcompletion` とコマンド入力状態を見て処理する。

## HTTP と検索候補

文書内の `httpRequest(request, callback)` は要求 ID を発行し、ポートでバックグラウンドへ送る。バックグラウンドは `fetch(request.url)` を行い、`request.json` により JSON または本文を返す。現在の共通処理は HTTP メソッドや追加ヘッダーを指定しない。失敗時は空文字列とエラー文字列を返すが、文書側のコールバックには本文だけ渡す。

検索エンジンごとの候補 API を持つが、Google の候補取得は空配列を返して終了する。URL や検索語は選択された外部エンジンの URL に渡る。

## GitHub Gist とローカル設定

設定画面の Sync は、`gist.github.com` を `gist.githubusercontent.com` の raw URL へ、`github.com` の blob URL を `raw.githubusercontent.com` へ変換して本文を取得する。取得だけでは保存せず、Save で設定へ反映する。

`autoupdategist` と `GISTURL` があれば、起動時に取得・解析・保存・配布する処理がある。更新結果でも自動更新が有効なら 1 時間後の再取得を予約する。ただし予約に `window.setTimeout` を使っており、Service Worker 上での継続動作は保証できない。

ローカル設定処理は `file://` のパスを読み、`~` を `homedirectory` に展開する。解析失敗は `code: -2`、取得失敗は `code: -1`、成功は `code: 0` を返す処理である。ただしバックグラウンド内で `window.parseConfig` を参照し、Service Worker の実行環境と整合していない。`:source` も現行コマンドとして未登録である。

## クリップボード

ページ側はコピー文字列の一時保存と追記を行い、バックグラウンドへコピーを要求する。貼り付けは現在タブまたは別タブで URL・検索として開く要求を送る。

バックグラウンドの `Clipboard.createTextArea()` は常に `null` を返し、コピーと貼り付けはそこで終了する。したがって現行の経路では OS のクリップボードを読み書きしない。権限の宣言やキー登録があっても、この機能を利用可能とは扱わない。

## はてなブックマーク

`showHatebComment` は現在のフレームの URL を `https://b.hatena.ne.jp/entry/json/` に続けて取得する。コメントのあるブックマークをユーザー名、コメント、タグ、日付の表にし、コメント件数 / 全ブックマーク件数とともに表示する。再実行で既存表示を消す。該当データがなければ `no entry` を表示する。

取得失敗時にはバックグラウンドから `success: false` を返すが、文書側は成功フラグを判定せず `res.data` を表示処理へ渡す。専用のエラー表示はない。既定キーは割り当てられていない。

## ChatGPT

`sendToChatGPT` は `https://chatgpt.com/` を新しいアクティブタブで開く。クエリー `q` は `settings.prompt`、改行、現在のフレームの URL を結合した文字列。`prompt` が未設定または空なら `summarize` を使う。本文や選択文字列は追加しない。

既定キーはなく、たとえば `map gc sendToChatGPT` で割り当てる。これは ChatGPT のページを開く処理で、外部ページ側での送信完了を確認する処理はない。

## 旧実行方式に依存する処理

| 処理 | 現行コードの状態 |
| --- | --- |
| JavaScript ブロック、自動実行、スクリプトヒント | `eval` を呼ぶ箇所があり、Manifest V3 の CSP 下で利用可能とは保証しない |
| スクリプト実行 | `chrome.tabs.executeScript` を使用する旧経路が残る。CSS 注入と更新時の再注入は `chrome.scripting` を使う |
| 外部 Vim | `http://127.0.0.1:<vimport>` へ `{data: 文字列}` を POST し、応答で入力欄を書き換える処理。バックグラウンドが `XMLHttpRequest` を使い、Service Worker での利用に制限がある |

ネットワーク取得とファイル取得は、宣言された権限と実行環境の制限を受ける。これらはコード経路の記録であり、Chrome 上での実動作確認済み機能という意味ではない。

## 実装参照

- [コマンドフレーム](../../cmdline_frame.html)、[画面生成](../../content_scripts/command.js)
- [設定 HTML](../../pages/options.html)、[設定画面処理](../../pages/options.js)
- [ポップアップ](../../pages/popup.js)、[有効状態とブラックリスト](../../background_scripts/popup.js)
- [外部取得とアクション](../../background_scripts/actions.js)、[Gist 更新](../../background_scripts/options.js)
- [クリップボード](../../background_scripts/clipboard.js)
- [コメント表示](../../content_scripts/hateb.js)
- [ChatGPT アクション](../../content_scripts/mappings.js)
