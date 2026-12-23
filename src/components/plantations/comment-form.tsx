"use client";

import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { TurnstileWidget, useTurnstile } from "@/components/auth/turnstile";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { socialLimits } from "@/constants/social";
import { socialRequest, type SocialFailure } from "@/lib/social/client";

import { SocialError } from "./social-error";

type CommentFormProps = {
  plantationId: string;
  onPublished: () => void;
};

export function CommentForm({ plantationId, onPublished }: CommentFormProps) {
  const t = useTranslations("social.form");
  const locale = useLocale();
  const field = useId();
  const captcha = useTurnstile();
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const [failure, setFailure] = useState<SocialFailure | null>(null);

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (sending || content.trim() === "") return;
    setSending(true);
    setFailure(null);
    const result = await socialRequest<{ id: string }>("/api/comments", {
      method: "POST",
      body: {
        plantation_id: plantationId,
        content,
        ...(captcha.token ? { captcha_token: captcha.token } : {}),
      },
    });
    setSending(false);
    // Un jeton ne sert qu'une fois.
    if (captcha.token) captcha.reset();
    if (result.ok) {
      setContent("");
      setNeedsCaptcha(false);
      onPublished();
      return;
    }
    if (result.code === "CAPTCHA_REQUIRED") setNeedsCaptcha(true);
    else setFailure(result);
  }

  return (
    <form onSubmit={(event) => void publish(event)} className="flex flex-col gap-3" data-comment-form>
      <label htmlFor={field} className="text-button">
        {t("label")}
      </label>
      <Textarea
        id={field}
        value={content}
        onChange={(event) => setContent(event.target.value)}
        maxLength={socialLimits.commentMax}
        placeholder={t("placeholder")}
        aria-describedby={`${field}-remaining`}
      />
      <p id={`${field}-remaining`} className="text-caption text-gray">
        {t("remaining", { count: socialLimits.commentMax - content.length })}
      </p>
      {needsCaptcha && (
        <>
          <p role="status" className="text-body">
            {t("captcha")}
          </p>
          <TurnstileWidget round={captcha.round} onToken={captcha.setToken} locale={locale} />
        </>
      )}
      <SocialError failure={failure} />
      <Button
        type="submit"
        icon={Send}
        loading={sending}
        disabled={content.trim() === "" || (needsCaptcha && !captcha.token)}
        className="self-start"
      >
        {t("submit")}
      </Button>
    </form>
  );
}
