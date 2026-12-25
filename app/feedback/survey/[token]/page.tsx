"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MessageSquareHeart,
  Send,
  Star,
} from "lucide-react";

import {
  getPublicFeedbackSurvey,
  submitPublicFeedbackSurvey,
} from "@/services/feedback.service";
import { getApiErrorMessage } from "@/services/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const RATING_LABELS: Record<number, string> = {
  1: "Rất chưa hài lòng",
  2: "Chưa hài lòng",
  3: "Bình thường",
  4: "Hài lòng",
  5: "Rất hài lòng",
};

export default function PublicFeedbackSurveyPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === "string" ? params.token : "";

  const [rating, setRating] = React.useState<number | null>(null);
  const [content, setContent] = React.useState("");
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);

  const {
    data: survey,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["public-feedback-survey", token],
    queryFn: () => getPublicFeedbackSurvey(token),
    enabled: Boolean(token),
    retry: false,
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      submitPublicFeedbackSurvey(token, {
        content: content.trim(),
        ...(rating !== null ? { rating } : {}),
      }),
    onSuccess: () => {
      setSubmitted(true);
      setSubmitError(null);
    },
    onError: (err) => {
      setSubmitError(getApiErrorMessage(err));
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!content.trim()) return;
    setSubmitError(null);
    submitMutation.mutate();
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-[#f4f7f5] via-white to-[#eef3f7] px-4 py-10">
      <div className="w-full max-w-xl space-y-6">
        {/* Minimal Brand Header */}
        <div className="flex items-center justify-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-[#17263b] text-lg font-bold text-white shadow-sm">
            S
          </div>
          <div>
            <div className="text-base font-bold tracking-wide text-[#17263b]">
              SIGNAL DESK
            </div>
            <div className="text-[11px] font-medium uppercase tracking-widest text-gray-500">
              Phiếu khảo sát khách hàng
            </div>
          </div>
        </div>

        <Card className="border-[#dde5e0] bg-white shadow-lg">
          <CardContent className="p-6 sm:p-8">
            {isLoading && (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Loader2 className="size-7 animate-spin text-[#173b2b]" />
                <p className="mt-3 text-sm text-gray-600">
                  Đang xác thực liên kết khảo sát...
                </p>
              </div>
            )}

            {!isLoading && isError && (
              <div className="flex flex-col items-center py-8 text-center">
                <AlertCircle className="size-10 text-red-500" />
                <h1 className="mt-3 text-lg font-bold text-gray-900">
                  Liên kết không hợp lệ
                </h1>
                <p className="mt-2 max-w-md text-sm text-gray-600">
                  {getApiErrorMessage(error) ||
                    "Liên kết khảo sát này không tồn tại hoặc đã bị thu hồi. Vui lòng liên hệ bộ phận hỗ trợ để nhận liên kết mới."}
                </p>
              </div>
            )}

            {!isLoading && !isError && survey && submitted && (
              <div
                data-testid="survey-thank-you"
                className="flex flex-col items-center py-8 text-center"
              >
                <div className="flex size-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="size-8" />
                </div>
                <h1 className="mt-4 text-xl font-bold text-[#17221c]">
                  Cảm ơn bạn đã gửi phản hồi!
                </h1>
                <p className="mt-2 max-w-md text-sm text-gray-600">
                  Ý kiến của bạn đã được ghi nhận an toàn. Đội ngũ phụ trách sẽ
                  xem xét và phản hồi sớm nhất nếu có vấn đề cần hỗ trợ.
                </p>
                <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600">
                  <Lock className="size-3.5" />
                  Liên kết khảo sát đã được đóng sau khi gửi.
                </p>
              </div>
            )}

            {!isLoading &&
              !isError &&
              survey &&
              !submitted &&
              survey.status === "USED" && (
                <div className="flex flex-col items-center py-8 text-center">
                  <CheckCircle2 className="size-10 text-emerald-600" />
                  <h1 className="mt-3 text-lg font-bold text-gray-900">
                    Phiếu khảo sát này đã được gửi
                  </h1>
                  <p className="mt-2 max-w-md text-sm text-gray-600">
                    Mỗi liên kết khảo sát chỉ được sử dụng một lần để đảm bảo
                    tính xác thực. Cảm ơn bạn đã chia sẻ ý kiến trước đó!
                  </p>
                </div>
              )}

            {!isLoading &&
              !isError &&
              survey &&
              !submitted &&
              survey.status === "EXPIRED" && (
                <div className="flex flex-col items-center py-8 text-center">
                  <Clock className="size-10 text-amber-500" />
                  <h1 className="mt-3 text-lg font-bold text-gray-900">
                    Liên kết khảo sát đã hết hạn
                  </h1>
                  <p className="mt-2 max-w-md text-sm text-gray-600">
                    Đường dẫn này đã quá thời hạn sử dụng. Vui lòng liên hệ nhân
                    viên phụ trách để nhận liên kết đánh giá mới.
                  </p>
                </div>
              )}

            {!isLoading &&
              !isError &&
              survey &&
              !submitted &&
              survey.status === "ACTIVE" && (
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="space-y-2 border-b border-gray-100 pb-4">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                      <MessageSquareHeart className="size-3.5" />
                      Đánh giá trải nghiệm dịch vụ
                    </div>
                    <h1 className="text-xl font-bold text-[#17221c]">
                      Xin chào {survey.customerName}
                      {survey.companyName ? ` (${survey.companyName})` : ""},
                    </h1>
                    <p className="text-sm text-gray-600">
                      Hãy chia sẻ cảm nhận thật của bạn để giúp chúng tôi cải
                      thiện chất lượng sản phẩm và dịch vụ hỗ trợ.
                    </p>
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                    >
                      {submitError}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label className="text-sm font-semibold text-gray-800">
                      Mức độ hài lòng của bạn (không bắt buộc)
                    </Label>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          data-testid={`public-rating-${star}`}
                          onClick={() =>
                            setRating((prev) => (prev === star ? null : star))
                          }
                          className={`rounded-lg p-1.5 transition-colors hover:bg-amber-50 ${
                            rating !== null && rating >= star
                              ? "text-amber-400"
                              : "text-gray-300"
                          }`}
                          aria-label={`Chọn ${star} sao`}
                        >
                          <Star className="size-8 fill-current" />
                        </button>
                      ))}
                      {rating !== null && (
                        <span className="ml-1 text-sm font-semibold text-gray-700">
                          {rating}/5 — {RATING_LABELS[rating]}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label
                      htmlFor="survey-content"
                      className="text-sm font-semibold text-gray-800"
                    >
                      Nội dung nhận xét / góp ý <span className="text-red-500">*</span>
                    </Label>
                    <Textarea
                      id="survey-content"
                      data-testid="public-survey-content"
                      rows={5}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="Chia sẻ điều bạn hài lòng hoặc bất kỳ vấn đề nào bạn đang gặp phải..."
                      className="resize-y bg-white text-sm"
                      required
                    />
                  </div>

                  <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-gray-600">
                    <Lock className="mt-0.5 size-4 shrink-0 text-slate-500" />
                    <span>
                      Thông tin liên hệ nhạy cảm (email, số điện thoại, số tài
                      khoản...) được tự động ẩn trước khi hệ thống phân loại tự
                      động. Liên kết này chỉ sử dụng một lần và hết hạn vào{" "}
                      <strong>
                        {new Date(survey.expiresAt).toLocaleDateString("vi-VN")}
                      </strong>
                      .
                    </span>
                  </div>

                  <Button
                    type="submit"
                    data-testid="btn-submit-public-survey"
                    disabled={submitMutation.isPending || !content.trim()}
                    className="h-11 w-full bg-[#173b2b] text-sm font-semibold text-white hover:bg-[#123023]"
                  >
                    {submitMutation.isPending ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        Đang gửi phản hồi...
                      </>
                    ) : (
                      <>
                        <Send className="size-4" />
                        Gửi phản hồi
                      </>
                    )}
                  </Button>
                </form>
              )}
          </CardContent>
        </Card>

        <p className="text-center text-xs text-gray-400">
          Powered by Signal Desk · Customer Experience Monitoring
        </p>
      </div>
    </main>
  );
}
