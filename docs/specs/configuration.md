# 設定と cVimrc

## 設定の取り扱い

設定は `chrome.storage.local` の `settings` に保存する。初期読み込みでは不足する項目を `defaultSettings` で補う。設定画面は既定値を元に cVimrc の解析結果、CSS、Gist URL を組み合わせて保存し、接続文書へ通知する。

通常のマッピングは、既定マッピング、ユーザー設定、現在の URL に一致する `site` ブロックの順に適用する。複数のサイトブロックが一致した場合も適用対象になる。サイトブロックのマッピングは通常設定へ追加し、オブジェクトとその他の設定も取り込む。この処理と、組み込みの [Speaker Deck キー](keybindings.md)は別の仕組みである。

## 構文

| 構文 | 内容 |
| --- | --- |
| `" コメント` | コメント。文末コメントも扱う |
| `set hud` / `set nohud` | 真偽値を設定する |
| `let scrollstep = 70` | 値を設定する |
| `let searchengine name = "URL"` | `searchengines` の要素を追加する |
| `let searchalias g = "google"` | `searchaliases` の要素を追加する |
| `let qmark a = ["URL"]` | `qmarks` の要素を追加する |
| `map j scrollDown` | 通常モードのマッピング |
| `imap <C-y> deleteWord` | 挿入用のマッピング |
| `unmap j k` / `iunmap <C-y>` | 指定キー列の割り当てを削除する |
| `unmapAll` / `iunmapAll` | 対応するマッピングの Trie を空にする |
| `command g tabnew google` | カスタムコマンドを定義する |
| `call scrollDown` | 文書読み込み後に実行する操作を定義する |
| `site "https://example.com/*" {` … `}` | URL パターンに応じた設定。開始の `{` の後に改行が必要 |
| `name(args) -> {{` … `}}` | JavaScript 関数の文字列を `FUNCTIONS` に保持する |
| `-> {{` … `}}` | 自動実行用の文字列を `AUTOFUNCTIONS` に保持する |

値は単引用符・二重引用符の文字列、非負の整数・小数、配列、定義済み識別子と添字参照を扱う。一般的な JavaScript の式、オブジェクトリテラル、負数を受け付ける文法ではない。改行後の `\` による行継続を持つ。

`let` で定義した識別子は解析中の参照表にも入る。`qmark`、`searchengine`、`searchalias` の単数名は保存時に複数形へ変換する。マッピングや `call` は `MAPPINGS` という改行区切りの文字列へ集約する。`parseConfig()` は解析値と元の `RC`、またはエラー情報を返す。

例：

```vim
set nosmoothscroll
let scrollstep = 70
let mapleader = ","
map <Leader>r reloadTab
map gq :tabnew google<Space>
unmap j k

site "https://example.com/*" {
  map j scrollDown
  map k scrollUp
}
```

`<Leader>` は通常マッピングの左辺で `mapleader` へ置換する。マッピング処理には `remap`、`iremap` の分岐もあるが、cVimrc の文法で直接受け付ける命令は `map`、`imap` である。

JavaScript ブロックはパース可能であることと実行可能であることを区別する。実行箇所の `eval` は Manifest V3 と CSP の制約を受ける。

## 既定値

以下は `background_scripts/options.js` の値。既定値があることは、全実行経路でその機能が動作する保証ではない。

### 真偽値

| 既定値 | 項目 |
| --- | --- |
| `true` | `hud`、`regexp`、`ignorecase`、`smartcase`、`incsearch`、`autofocus`、`insertmappings`、`dimhintcharacters`、`changelog` |
| `false` | `scalehints`、`linkanimations`、`sortlinkhints`、`numerichints`、`cncpcompletion`、`autohidecursor`、`typelinkhints`、`defaultnewtabpage`、`smoothscroll`、`autoupdategist`、`nativelinkorder`、`showtabindices`、`localconfig`、`completeonopen`、`debugcss` |

### 数値

| 項目 | 既定値 | 用途 |
| --- | --- | --- |
| `searchlimit` | `25` | 補完・検索件数の指定 |
| `scrollstep` | `70` | 通常の縦スクロール量 |
| `fullpagescrollpercent` | `0` | 全ページスクロールの割合。`0` は 100% 相当 |
| `typelinkhintsdelay` | `300` | ヒント確定後の入力抑制時間、ミリ秒 |
| `scrollduration` | `500` | 滑らかなスクロールの時間、ミリ秒 |
| `zoomfactor` | `0.1` | 倍率の変化量 |
| `timeoutlen` | `1000` | 設定は定義されているが、実装内に参照箇所がない |
| `vimport` | `8001` | 外部 Vim サーバーの接続ポート |

### 文字列とコレクション

| 項目 | 既定値 |
| --- | --- |
| `mapleader` | バックスラッシュ 1 文字 |
| `defaultengine` | `google` |
| `hintcharacters` | `asdfgqwertzxcvb` |
| `barposition` | `top` |
| `configpath`、`locale`、`homedirectory`、`langmap` | 空文字列 |
| `completionengines` | `["google", "duckduckgo", "wikipedia", "amazon"]` |
| `blacklists` | `[]` |
| `qmarks`、`sites`、`searchengines`、`searchaliases` | `{}` |
| `nextmatchpattern` | `((?!first)(next\|older\|more\|>\|›\|»\|forward\| )+)` |
| `previousmatchpattern` | `((?!last)(prev(ious)?\|newer\|back\|«\|less\|<\|‹\| )+)` |

`RC`、`MAPPINGS`、`GISTURL` は空文字列、`FUNCTIONS` は空オブジェクト。`COMMANDBARCSS` は同梱の既定スタイル文字列である。`debugcss` が真の場合は保存済み CSS を既定 CSS へ戻す。

`prompt` は `defaultSettings` に定義されていないが、`sendToChatGPT` が参照する。未設定または空なら実行時に `summarize` を使う。

## URL パターンと除外

ブラックリストと `site` は共通の `matchLocation()` による URL パターンを使う。Chrome の登録パターンそのものではなく、拡張側の照合処理である。

ブラックリストが一致すれば無効化対象となる。先頭 `@` の一致は許可として扱い、そこでブラックリスト判定を終了する。ポップアップ側の切り替え処理は現在の URL に一致した項目を削除し、一致がなければ `protocol + '//' + hostname + '/*'` を追加する。リストは cVimrc の `let blacklists = ...` とも同期する。

## 既定の挿入用マッピング

| キー | 割り当て |
| --- | --- |
| `<C-y>` / `<C-p>` | 前 / 次の単語を削除 |
| `<C-i>` / `<C-e>` | 行頭 / 行末 |
| `<C-u>` / `<C-o>` | 行頭まで / 行末までを削除 |
| `<C-f>` / `<C-b>` | 次 / 前の文字 |
| `<C-j>` / `<C-k>` | 次 / 前の行 |
| `<C-l>` / `<C-h>` | 次 / 前の単語 |

解除キーなどの処理は挿入用マッピングに先行するため、同じキー名でも現在のモードによって到達する処理が変わる。

## パーサーの管理

編集元は `cvimrc_parser/parser.peg`。生成物は `cvimrc_parser/parser.js` と、実行用の `content_scripts/cvimrc_parser.js`。公開名はグローバルの `RCParser` である。

```sh
./node_modules/.bin/pegjs --format globals --export-var RCParser --output cvimrc_parser/parser.js cvimrc_parser/parser.peg
./node_modules/.bin/prettier --write cvimrc_parser/parser.js
cp cvimrc_parser/parser.js content_scripts/cvimrc_parser.js
```

## 実装参照

- [既定設定と保存](../../background_scripts/options.js)
- [パーサー文法](../../cvimrc_parser/parser.peg)
- [解析結果のラップと URL 照合](../../content_scripts/utils.js)
- [サイト設定の適用](../../content_scripts/command.js)
- [マッピングの解析](../../content_scripts/mappings.js)
