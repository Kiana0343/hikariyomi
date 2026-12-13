# GitHub Pages で公開する手順

パソコンのブラウザ（Chrome・Edge・Safari など）で操作します。iPhone だけではフォルダをまとめて送れないため、最初の公開はパソコンで行ってください。費用はかかりません（クレジットカードの登録も不要です）。

## 1. GitHub のアカウントを作る（まだの場合）
1. https://github.com/signup を開く
2. メールアドレス・パスワード・ユーザー名を入れて登録する
   - ユーザー名は公開URLの一部になります（例：ユーザー名が `kiana-photo` なら `https://kiana-photo.github.io/hikariyomi/`）

## 2. 置き場所（リポジトリ）を作る
1. GitHub の右上「＋」→「New repository」
2. Repository name に `hikariyomi` と入れる
3. 「Public」を選ぶ（無料プランで GitHub Pages を使うには Public が必要です。中身はサイトのコードだけで、個人情報は入っていません）
4. 「Add a README file」などのチェックは入れずに「Create repository」

## 3. ファイルを送る
1. 作成直後の画面にある「uploading an existing file」のリンクを押す
2. zip を解凍してできた `hikariyomi` フォルダを開き、**中身をすべて選んで**（`index.html`、`css`、`js`、`assets` など）ブラウザの画面にドラッグ＆ドロップする
   - フォルダごとではなく「中身」を入れるのがポイントです。`index.html` がいちばん上の階層に来るようにします
3. 下の「Commit changes」を押す

## 4. 公開をオンにする
1. リポジトリの上のタブ「Settings」→ 左のメニュー「Pages」
2. 「Build and deployment」の Source を「Deploy from a branch」にする
3. Branch を「main」、その右を「/ (root)」にして「Save」
4. 1〜2分待って Pages の画面を開き直すと、上に「Your site is live at https://（ユーザー名）.github.io/hikariyomi/」と出ます

## 5. iPhone のホーム画面に追加する
1. iPhone の Safari で、上の URL を開く
2. 画面下の共有ボタン（四角から上向きの矢印）→「ホーム画面に追加」→「追加」
3. ホーム画面の「ヒカリヨミ」アイコンから開くと、アプリのように全画面で使えます
4. 現在地ボタンを初めて押すと位置情報の許可を聞かれるので「許可」を選んでください

## 新しい版に更新するとき
1. リポジトリのトップで「Add file」→「Upload files」
2. 新しい zip の中身を同じようにドラッグ＆ドロップ →「Commit changes」（同じ名前のファイルは上書きされます）
3. 数分で公開中のサイトに反映されます。iPhone で古いままに見えるときは、アプリを一度閉じて開き直してください
4. 版の説明で「削除したファイル」があると書かれていたときは、そのファイルを GitHub の画面で開き、右上の「…」→「Delete file」で消してください

## Claude が GitHub に直接送った更新を公開するとき（0.2.0 から）
0.2.0 からは、zip を使わずに Claude がリポジトリへ直接変更を送ります。変更はまず「プルリクエスト（PR）」という形で届き、あなたが「マージ（取り込み）」を押すと公開中のサイトに反映されます。

1. GitHub でリポジトリを開き、上のタブ「Pull requests」を押す（Claude が送ったリンクからでも開けます）
2. 「0.2.0 …」のような名前のプルリクエストを開く
3. 中身を見たいときは「Files changed」タブで、変更されたファイルを確認できます（見なくても大丈夫です）
4. 「Conversation」タブの下のほうにある緑の「Merge pull request」→「Confirm merge」を押す
5. 1〜2分待つと公開中のサイトに反映されます。上のタブ「Actions」で、いちばん上の「pages build and deployment」に緑のチェックが付けば完了です
6. iPhone で古いままに見えるときは、ホーム画面のアプリを一度閉じて開き直してください
