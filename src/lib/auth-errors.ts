/** Supabase Auth のよくあるエラーを日本語にする（知らないものはそのまま） */
export function authErrorJa(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) {
    return "メールアドレスかパスワードが違います。パスワードを忘れたときは、下の「パスワードを忘れた」から再設定できます。";
  }
  if (m.includes("email not confirmed")) {
    return "メールアドレスの確認がまだ終わっていません。届いた確認メールのリンクを開いてください（届いていなければ「新規登録」から送り直せます）。";
  }
  if (m.includes("user already registered") || m.includes("already been registered")) {
    return "このメールアドレスはすでに登録されています。ログインするか、パスワードを再設定してください。";
  }
  if (m.includes("rate limit") || m.includes("too many")) {
    return "メールを送る回数の上限に達しました。しばらく（1 時間ほど）待ってから、もう一度お試しください。";
  }
  const wait = m.match(/after (\d+) seconds?/);
  if (wait) return `続けて送れません。${wait[1]} 秒ほど待ってから、もう一度お試しください。`;
  if (m.includes("password should be at least") || m.includes("weak password")) {
    return "パスワードが短すぎるか、簡単すぎます。6 文字以上で、推測されにくいものにしてください。";
  }
  if (m.includes("should be different from the old password")) {
    return "前と同じパスワードです。別のパスワードにしてください。";
  }
  if (m.includes("unable to validate email") || m.includes("invalid format")) return "メールアドレスの形が正しくありません。";
  if (m.includes("auth session missing")) return "再設定のリンクの有効期限が切れているか、別のブラウザで開かれています。もう一度、再設定のメールを申し込んでください。";
  return message;
}
