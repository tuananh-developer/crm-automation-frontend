"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
  TriangleAlert,
} from "lucide-react";

import {
  createFeedback,
  createFeedbackSurvey,
  getCustomerFeedback,
  getCustomerFeedbackSurveys,
} from "@/services/feedback.service";
import { getApiErrorMessage } from "@/services/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/components/segments/segment-utils";
import type {
  CreateFeedbackSurveyResponse,
  CustomerFeedbackItem,
} from "@/types/feedback";

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_ATTEMPTS = 20; // 60s max automatic polling budget
const STUCK_THRESHOLD_MS = 60_000; // 60s before a NEW item is considered stuck/timed-out

function isFeedbackStuck(
  item: CustomerFeedbackItem,
  pollingTimedOut: boolean,
): boolean {
  if (item.status !== "NEW") return false;
  if (pollingTimedOut) return true;
  const timestamp = new Date(item.createdAt || item.receivedAt).getTime();
  if (Number.isNaN(timestamp)) return pollingTimedOut;
  return Date.now() - timestamp > STUCK_THRESHOLD_MS;
}

interface CustomerFeedbackTabProps {
  customerId: string;
  customerEmail?: string | null;
}

export function CustomerFeedbackTab({
  customerId,
  customerEmail,
}: CustomerFeedbackTabProps) {
  return (
    <CustomerFeedbackTabContent
      key={customerId}
      customerId={customerId}
      customerEmail={customerEmail}
    />
  );
}

function CustomerFeedbackTabContent({
  customerId,
  customerEmail,
}: CustomerFeedbackTabProps) {
  const queryClient = useQueryClient();
  const [activePanel, setActivePanel] = React.useState<
    "none" | "survey" | "offline"
  >("none");
  const [content, setContent] = React.useState("");
  const [source, setSource] = React.useState("PHONE_CALL");
  const [rating, setRating] = React.useState<number | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [surveyEmail, setSurveyEmail] = React.useState(customerEmail ?? "");
  const [sendEmailInvite, setSendEmailInvite] = React.useState(false);
  const [expiresInDays, setExpiresInDays] = React.useState(7);
  const [surveyError, setSurveyError] = React.useState<string | null>(null);
  const [latestSurvey, setLatestSurvey] =
    React.useState<CreateFeedbackSurveyResponse | null>(null);
  const [copiedUrl, setCopiedUrl] = React.useState(false);
  const [isPollingTimedOut, setIsPollingTimedOut] = React.useState(false);
  const pollAttemptsRef = React.useRef(0);

  const {
    data: feedbackList = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["customer-feedback", customerId],
    queryFn: () => getCustomerFeedback(customerId),
    refetchInterval: (query) => {
      if (query.state.status === "error") {
        return false;
      }
      const data = query.state.data;
      const hasActiveNew =
        Array.isArray(data) &&
        data.some((item) => {
          if (item.status !== "NEW") return false;
          const createdMs = new Date(
            item.createdAt || item.receivedAt,
          ).getTime();
          return (
            Number.isNaN(createdMs) ||
            Date.now() - createdMs <= STUCK_THRESHOLD_MS
          );
        });

      if (!hasActiveNew) {
        pollAttemptsRef.current = 0;
        return false;
      }

      if (pollAttemptsRef.current >= MAX_POLL_ATTEMPTS) {
        setTimeout(() => setIsPollingTimedOut(true), 0);
        return false;
      }

      pollAttemptsRef.current += 1;
      return POLL_INTERVAL_MS;
    },
  });

  const { data: surveyHistory = [], refetch: refetchSurveys } = useQuery({
    queryKey: ["customer-feedback-surveys", customerId],
    queryFn: () => getCustomerFeedbackSurveys(customerId),
  });

  const handleManualRefresh = () => {
    pollAttemptsRef.current = 0;
    setIsPollingTimedOut(false);
    void refetch();
    void refetchSurveys();
  };

  const createSurveyMutation = useMutation({
    mutationFn: () =>
      createFeedbackSurvey(customerId, {
        sendEmail: sendEmailInvite,
        expiresInDays,
        ...(surveyEmail.trim() ? { recipientEmail: surveyEmail.trim() } : {}),
      }),
    onSuccess: (data) => {
      setLatestSurvey(data);
      setSurveyError(null);
      setCopiedUrl(false);
      queryClient.invalidateQueries({
        queryKey: ["customer-feedback-surveys", customerId],
      });
    },
    onError: (err) => {
      setSurveyError(getApiErrorMessage(err));
    },
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      createFeedback({
        customerId,
        source,
        content,
        ...(rating !== null ? { rating } : {}),
      }),
    onSuccess: () => {
      setContent("");
      setRating(null);
      setActivePanel("none");
      setSubmitError(null);
      pollAttemptsRef.current = 0;
      setIsPollingTimedOut(false);
      queryClient.invalidateQueries({
        queryKey: ["customer-feedback", customerId],
      });
      queryClient.invalidateQueries({
        queryKey: ["customer-360", customerId],
      });
    },
    onError: (err) => {
      setSubmitError(getApiErrorMessage(err));
    },
  });

  const handleCopySurveyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    setSubmitError(null);
    submitMutation.mutate();
  };

  const handleCreateSurvey = (e: React.FormEvent) => {
    e.preventDefault();
    setSurveyError(null);
    createSurveyMutation.mutate();
  };

  const hasStuckNewItems = feedbackList.some((item) =>
    isFeedbackStuck(item, isPollingTimedOut),
  );

  return (
    <div data-testid="customer-feedback-container" className="space-y-6">
      {/* Header with Survey Invite & Offline Log Triggers */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e2e8e4] bg-[#f9faf9] p-4">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare className="size-5 text-[var(--app-accent)]" />
            <h3 className="text-base font-bold text-[#17221c]">
              Customer feedback & CSAT monitoring (WF14)
            </h3>
            <Badge tone="info" className="text-[11px]">
              AI classification
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">
            Gửi liên kết khảo sát dùng 1 lần để khách hàng tự đánh giá. Hệ thống tự động khử PII, phân loại cảm xúc bằng AI và escalation khi cần.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            data-testid="btn-open-survey-panel"
            onClick={() =>
              setActivePanel((prev) => (prev === "survey" ? "none" : "survey"))
            }
            className="bg-[var(--app-accent)] text-white hover:bg-[#123023]"
          >
            <Link2 className="size-4" />
            {activePanel === "survey" ? "Đóng lời mời" : "Mời khách đánh giá"}
          </Button>

          <Button
            type="button"
            variant="outline"
            data-testid="btn-open-feedback-form"
            onClick={() =>
              setActivePanel((prev) => (prev === "offline" ? "none" : "offline"))
            }
          >
            <PhoneCall className="size-3.5" />
            {activePanel === "offline"
              ? "Đóng form"
              : "Ghi nhận offline"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleManualRefresh}
            disabled={isFetching}
            title="Refresh"
          >
            <RefreshCw
              className={`size-4 ${isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {/* Primary Flow: Create Single-Use Customer Survey Link */}
      {activePanel === "survey" && (
        <Card
          data-testid="feedback-survey-card"
          className="border-emerald-200 bg-emerald-50/20"
        >
          <CardContent className="space-y-4 p-5">
            <div>
              <h4 className="text-sm font-bold text-[#17221c]">
                Tạo liên kết khảo sát dùng 1 lần cho khách hàng
              </h4>
              <p className="mt-0.5 text-xs text-gray-600">
                Khách hàng mở link trực tiếp (không cần đăng nhập CRM) để tự chọn sao và gửi phản hồi.
              </p>
            </div>

            {surveyError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              >
                {surveyError}
              </div>
            )}

            <form onSubmit={handleCreateSurvey} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="survey-recipient-email"
                    className="text-xs font-semibold text-gray-600"
                  >
                    Email khách hàng nhận khảo sát
                  </Label>
                  <Input
                    id="survey-recipient-email"
                    type="email"
                    value={surveyEmail}
                    onChange={(e) => setSurveyEmail(e.target.value)}
                    placeholder="customer@company.com"
                    className="h-8 bg-white text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="survey-expires-days"
                    className="text-xs font-semibold text-gray-600"
                  >
                    Thời hạn hiệu lực (ngày)
                  </Label>
                  <Input
                    id="survey-expires-days"
                    type="number"
                    min={1}
                    max={30}
                    value={expiresInDays}
                    onChange={(e) =>
                      setExpiresInDays(
                        Math.min(30, Math.max(1, Number(e.target.value) || 7)),
                      )
                    }
                    className="h-8 bg-white text-xs"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={sendEmailInvite}
                  onChange={(e) => setSendEmailInvite(e.target.checked)}
                  className="size-4 rounded border-gray-300"
                />
                <Mail className="size-3.5 text-gray-500" />
                Gửi email mời đánh giá tự động qua SMTP backend
              </label>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActivePanel("none")}
                >
                  Đóng
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="btn-create-survey-link"
                  disabled={createSurveyMutation.isPending}
                  className="bg-[var(--app-accent)] text-white hover:bg-[#123023]"
                >
                  {createSurveyMutation.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Đang tạo...
                    </>
                  ) : sendEmailInvite ? (
                    <>
                      <Mail className="size-3.5" />
                      Tạo & Gửi email mời
                    </>
                  ) : (
                    <>
                      <Link2 className="size-3.5" />
                      Tạo link khảo sát
                    </>
                  )}
                </Button>
              </div>
            </form>

            {latestSurvey && (
              <div
                data-testid="generated-survey-box"
                className="space-y-2 rounded-lg border border-emerald-200 bg-white p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-800">
                    Liên kết khảo sát đã sẵn sàng (dùng 1 lần):
                  </span>
                  {latestSurvey.emailSent ? (
                    <Badge tone="success" className="text-[10px]">
                      Đã gửi email thành công
                    </Badge>
                  ) : latestSurvey.emailError ? (
                    <Badge tone="warning" className="text-[10px]">
                      Chưa gửi email: {latestSurvey.emailError}
                    </Badge>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded bg-gray-100 px-2.5 py-1.5 text-[11px] text-gray-800">
                    {latestSurvey.surveyUrl}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="btn-copy-survey-url"
                    onClick={() => void handleCopySurveyUrl(latestSurvey.surveyUrl)}
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="size-3.5 text-emerald-600" />
                        Đã copy
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" />
                        Copy link
                      </>
                    )}
                  </Button>
                  <a
                    href={latestSurvey.surveyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                  >
                    <ExternalLink className="size-3.5" />
                    Mở thử
                  </a>
                </div>
                <p className="text-[11px] text-gray-500">
                  Hết hạn: {formatDateTime(latestSurvey.expiresAt)}. Mẹo demo: copy
                  link mở bằng cửa sổ ẩn danh (Incognito) để đóng vai khách hàng gửi
                  phản hồi.
                </p>
              </div>
            )}

            {surveyHistory.length > 0 && (
              <div className="space-y-1.5 border-t border-emerald-100 pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                  Lịch sử lời mời khảo sát gần đây ({surveyHistory.length})
                </p>
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {surveyHistory.slice(0, 5).map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-white/80 px-2.5 py-1.5 text-[11px] text-gray-700"
                    >
                      <span className="truncate">
                        {item.recipientEmail || "Link chia sẻ trực tiếp"} ·{" "}
                        {formatDateTime(item.createdAt)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.emailSentAt && (
                          <Badge tone="info" className="text-[10px]">
                            Đã gửi mail
                          </Badge>
                        )}
                        <Badge
                          tone={
                            item.status === "USED"
                              ? "success"
                              : item.status === "EXPIRED"
                                ? "neutral"
                                : "warning"
                          }
                          className="text-[10px]"
                        >
                          {item.status === "USED"
                            ? "Khách đã gửi"
                            : item.status === "EXPIRED"
                              ? "Hết hạn"
                              : "Chờ phản hồi"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Secondary Flow: Log Offline/Phone Feedback */}
      {activePanel === "offline" && (
        <Card
          data-testid="feedback-form-card"
          className="border-slate-200 bg-slate-50/60"
        >
          <CardContent className="p-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h4 className="text-sm font-bold text-[#17221c]">
                  Ghi nhận phản hồi qua điện thoại / trực tiếp (Offline)
                </h4>
                <p className="mt-0.5 text-xs text-gray-500">
                  Chỉ dùng khi khách hàng gọi điện hoặc trao đổi trực tiếp với nhân viên.
                </p>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                >
                  {submitError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="fb-source"
                    className="text-xs font-semibold text-gray-600"
                  >
                    Kênh tiếp nhận
                  </Label>
                  <Input
                    id="fb-source"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="VD: EMAIL, CALL, WEB_PORTAL"
                    className="h-8 bg-white text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="fb-rating"
                    className="text-xs font-semibold text-gray-600"
                  >
                    Đánh giá mức độ hài lòng (1 - 5 sao, không bắt buộc)
                  </Label>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        data-testid={`btn-feedback-rating-${star}`}
                        onClick={() =>
                          setRating((prev) => (prev === star ? null : star))
                        }
                        className={`transition-colors ${
                          rating !== null && rating >= star
                            ? "text-amber-400"
                            : "text-gray-300"
                        }`}
                        aria-label={`Chọn ${star} sao`}
                      >
                        <Star className="size-5 fill-current" />
                      </button>
                    ))}
                    <span className="text-xs font-bold text-gray-700">
                      {rating !== null
                        ? `${rating}/5 sao`
                        : "Chưa chọn đánh giá"}
                    </span>
                    {rating !== null && (
                      <button
                        type="button"
                        onClick={() => setRating(null)}
                        className="text-[11px] font-medium text-gray-500 underline hover:text-gray-700"
                      >
                        Bỏ chọn
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="fb-content"
                  className="text-xs font-semibold text-gray-600"
                >
                  Nội dung phản hồi (Tự động khử PII trước khi gửi AI)
                </Label>
                <Textarea
                  id="fb-content"
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Ghi chép nhận xét, phản ánh hoặc yêu cầu hỗ trợ của khách hàng..."
                  className="bg-white text-xs"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setActivePanel("none")}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="btn-submit-feedback"
                  disabled={submitMutation.isPending || !content.trim()}
                  className="bg-[var(--app-accent)] text-white hover:bg-[#123023]"
                >
                  {submitMutation.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Đang xử lý...
                    </>
                  ) : (
                    <>
                      <Send className="size-3.5" />
                      Gửi & Phân loại AI
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Stuck / Timed-out Polling Notice */}
      {hasStuckNewItems && (
        <div
          role="status"
          data-testid="feedback-polling-timeout-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <div className="flex items-center gap-2">
            <TriangleAlert className="size-4 shrink-0 text-amber-600" />
            <span>
              Một số phản hồi đang chờ AI phân loại lâu hơn dự kiến. Đã tạm dừng
              tự động làm mới để tránh quá tải.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleManualRefresh}
            disabled={isFetching}
          >
            <RefreshCw
              className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
            />
            Kiểm tra lại ngay
          </Button>
        </div>
      )}

      {/* Background Refresh Error Banner when cached items exist */}
      {isError && feedbackList.length > 0 && (
        <div
          role="alert"
          data-testid="feedback-refresh-error-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <div className="flex items-center gap-2">
            <TriangleAlert className="size-4 shrink-0 text-red-600" />
            <span>
              Không thể làm mới danh sách phản hồi: {getApiErrorMessage(error)}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleManualRefresh}
          >
            <RefreshCw className="size-3.5" />
            Thử lại
          </Button>
        </div>
      )}

      {/* Feedback List */}
      {isLoading ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-gray-500">
          <Loader2 className="size-6 animate-spin text-[var(--app-accent)]" />
          <p className="text-xs">Đang tải danh sách phản hồi...</p>
        </div>
      ) : isError ? (
        <Card
          role="alert"
          data-testid="feedback-query-error-card"
          className="border-red-200 bg-red-50/60 p-6 text-center"
        >
          <TriangleAlert className="mx-auto size-7 text-red-600" />
          <p className="mt-2 text-xs font-bold text-red-900">
            Không thể tải danh sách phản hồi của khách hàng
          </p>
          <p className="mt-1 text-xs text-red-700">
            {getApiErrorMessage(error)}
          </p>
          <div className="mt-3 flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleManualRefresh}
            >
              <RefreshCw className="size-3.5" />
              Thử tải lại
            </Button>
          </div>
        </Card>
      ) : feedbackList.length === 0 ? (
        <Card className="border-dashed border-gray-300 bg-gray-50/50 p-6 text-center">
          <MessageSquare className="mx-auto size-7 text-gray-400" />
          <p className="mt-2 text-xs font-medium text-gray-600">
            Chưa có phản hồi nào được ghi nhận cho khách hàng này.
          </p>
        </Card>
      ) : (
        <div data-testid="feedback-list" className="space-y-3">
          {feedbackList.map((item) => (
            <FeedbackItemCard
              key={item.id}
              item={item}
              isStuck={isFeedbackStuck(item, isPollingTimedOut)}
              onRetry={handleManualRefresh}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FeedbackItemCard({
  item,
  isStuck,
  onRetry,
}: {
  item: CustomerFeedbackItem;
  isStuck: boolean;
  onRetry: () => void;
}) {
  const isEscalated =
    item.status === "ESCALATED" || item.urgency === "CRITICAL";

  return (
    <Card
      data-testid={`feedback-item-${item.id}`}
      className={`overflow-hidden transition-all ${
        isEscalated ? "border-red-300 bg-red-50/20" : "border-[#e2e8e4]"
      }`}
    >
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Sentiment Badge */}
            {item.sentiment && (
              <Badge
                tone={
                  item.sentiment === "POSITIVE"
                    ? "success"
                    : item.sentiment === "NEGATIVE"
                      ? "danger"
                      : "neutral"
                }
              >
                {item.sentiment}
              </Badge>
            )}

            {/* Category */}
            {item.category && <Badge tone="info">{item.category}</Badge>}

            {/* Urgency */}
            {item.urgency && (
              <Badge
                tone={
                  item.urgency === "CRITICAL" || item.urgency === "HIGH"
                    ? "danger"
                    : item.urgency === "MEDIUM"
                      ? "warning"
                      : "neutral"
                }
              >
                Khẩn cấp: {item.urgency}
              </Badge>
            )}

            {/* Escalation Pill */}
            {isEscalated && (
              <Badge tone="danger" className="animate-pulse gap-1 font-bold">
                <ShieldAlert className="size-3" />
                ĐÃ LEO THANG (ESCALATED)
              </Badge>
            )}

            {/* Processing / Status Badges */}
            {item.status === "NEW" && !isStuck && (
              <Badge tone="warning" className="animate-pulse gap-1 font-medium">
                <Loader2 className="size-3 animate-spin" />
                Đang phân loại AI...
              </Badge>
            )}

            {item.status === "NEW" && isStuck && (
              <Badge
                tone="warning"
                data-testid={`feedback-stuck-badge-${item.id}`}
                className="gap-1 font-medium"
              >
                <AlertCircle className="size-3" />
                Quá thời gian chờ AI (Stuck)
              </Badge>
            )}

            {item.status === "FAILED" && (
              <Badge tone="danger" className="gap-1 font-medium">
                <AlertCircle className="size-3" />
                Phân loại thất bại
              </Badge>
            )}

            {(item.status === "PROCESSED" || item.status === "RESOLVED") && (
              <Badge
                tone="success"
                data-testid={`feedback-success-badge-${item.id}`}
                className="font-medium"
              >
                {item.status === "RESOLVED" ? "Đã giải quyết" : "Đã phân loại AI"}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-gray-400">
            {item.rating !== null && item.rating !== undefined && (
              <>
                <span className="flex items-center gap-0.5 font-bold text-amber-500">
                  <Star className="size-3.5 fill-current" />
                  {item.rating}/5
                </span>
                <span>•</span>
              </>
            )}
            <span className="flex items-center gap-1">
              <Clock className="size-3" />
              {formatDateTime(item.receivedAt || item.createdAt)}
            </span>
          </div>
        </div>

        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#17221c]">
          {item.content}
        </p>

        {item.errorMessage && (
          <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">
            <strong>Lỗi:</strong> {item.errorMessage}
          </div>
        )}

        {item.status === "NEW" && isStuck && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-900">
            <span>
              Tiến trình phân loại AI chưa phản hồi. Bạn có thể bấm kiểm tra lại
              trạng thái.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRetry}
              className="h-6 px-2 text-[11px]"
            >
              <RefreshCw className="size-3" />
              Kiểm tra lại
            </Button>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#edf0ee] pt-2 text-[11px] text-gray-500">
          <span>
            Kênh: <strong className="text-gray-700">{item.source}</strong>
          </span>
          <span>
            Trạng thái: <strong className="text-gray-700">{item.status}</strong>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
