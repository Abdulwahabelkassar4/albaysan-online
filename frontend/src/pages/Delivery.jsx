import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import axiosClient from "../api/axiosClient.js";
import { useToast } from "../context/ToastContext.jsx";
import { useTranslation } from "react-i18next";
import { useCart } from "../context/CartContext.jsx";
import { CalendarIcon, ShieldIcon, TruckIcon, SparkleIcon } from "../components/icons.jsx";
import { buildWhatsAppLink } from "../config/contact.js";

const Delivery = () => {
  const { register, handleSubmit, reset, formState } = useForm();
  const { showToast } = useToast();
  const { t, i18n } = useTranslation();
  const { cartItems, totalPrice, clearCart, getItemPrice, openCart } = useCart();
  const isRTL = i18n.language === "ar";

  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [stockError, setStockError] = useState("");
  const stockErrorRef = useRef(null);

  useEffect(() => { setStockError(""); }, [cartItems]);
  useEffect(() => { if (stockError) stockErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [stockError]);

  useEffect(() => {
    const savedCode = sessionStorage.getItem("applied_promo_code");
    if (savedCode) {
      setPromoCodeInput(savedCode);
      handleApplyPromo(savedCode);
    }
  }, []);

  const handleApplyPromo = async (codeToTest) => {
    const code = (typeof codeToTest === "string" ? codeToTest : promoCodeInput).trim();
    if (!code) {
      showToast("يرجى كتابة كود الخصم أولاً", "error");
      return;
    }
    setValidatingPromo(true);
    try {
      const { data } = await axiosClient.post("/api/promo-codes/validate", {
        code,
        cartItems,
        subtotal: totalPrice,
      });
      if (data.valid) {
        setAppliedPromo(data);
        showToast(data.message || "تم تطبيق الخصم بنجاح 🎉", "success");
      }
    } catch (error) {
      console.error(error);
      const msg = error.response?.data?.message || "كود الخصم غير صالح";
      setAppliedPromo(null);
      showToast(msg, "error");
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoCodeInput("");
    sessionStorage.removeItem("applied_promo_code");
    showToast("تم إزالة كود الخصم", "info");
  };

  const deliveryFee = 2.00;
  const subtotal = totalPrice;
  const discountAmount = appliedPromo ? Number(appliedPromo.discountAmount) || 0 : 0;
  const finalTotal = Math.max(0, subtotal - discountAmount) + deliveryFee;

  const discountLabel = appliedPromo
    ? appliedPromo.discountType === "percentage"
      ? `${appliedPromo.discountValue}%`
      : `${appliedPromo.discountValue} د.أ`
    : "";

  const formatOrderDetails = () => {
    if (!cartItems.length) {
      return t("orders.cartEmpty");
    }
    const lines = cartItems.map((item) => {
      const itemPrice = getItemPrice(item);
      let line = `• ${item.name} (${item.size || "وسيط"}، ${item.color || "افتراضي"}) × ${item.qty} = ${(itemPrice * item.qty).toFixed(2)} د.أ`;
      if (item.configSnapshot?.length) {
        const treeLines = item.configSnapshot.map(
          (e) => `   ↳ ${e.pieceName ? `${e.pieceName}: ` : ""}${e.optionName}: ${e.selectedValue}${e.priceAdjustment > 0 ? ` (+${e.priceAdjustment} د.أ)` : ""}`
        );
        line += `\n${treeLines.join("\n")}`;
      }
      return line;
    });
    let summary = `${lines.join("\n")}\n\nالمجموع الفرعي: ${subtotal.toFixed(2)} د.أ`;
    if (discountAmount > 0) {
      summary += `\nخصم الكود (${appliedPromo.promoCode} - ${discountLabel}): -${discountAmount.toFixed(2)} د.أ`;
    }
    summary += `\nرسوم التوصيل الثابتة: 2.00 د.أ\nالإجمالي الكلي: ${finalTotal.toFixed(2)} د.أ`;
    return summary;
  };

  const orderDetails = formatOrderDetails();
  const steps = t("deliveryPage.steps", { returnObjects: true });
  const stepIcons = [TruckIcon, ShieldIcon, CalendarIcon];

  const onSubmit = async (values) => {
    setStockError("");
    if (cartItems.length === 0) {
      showToast(t("deliveryPage.toast.cartEmpty"), "error");
      return;
    }

    try {
      const { customerName, phone, address, height, weight } = values;

      const itemBlocks = cartItems.map((item) => {
        const sizeStr = item.size ? `المقاس ${item.size}` : "المقاس موحد";
        const colorStr = item.color ? `اللون ${item.color}` : "لون قياسي";
        let lines = [`* ${item.name} (${sizeStr}، ${colorStr}) × ${item.qty || 1}`];

        // Customization / Pieces options
        if (item.configSnapshot?.length) {
          item.configSnapshot.forEach((c) => {
            let optStr = `${c.pieceName ? `${c.pieceName} : ` : ""}${c.optionName} : ${c.selectedValue}`;
            if (c.priceAdjustment && c.priceAdjustment > 0) {
              optStr += ` (+${c.priceAdjustment} د.أ)`;
            }
            lines.push(`  ↳ [${optStr} ]`);
          });
        }

        // Product description (the text describing the product)
        const itemDesc = item.description || item.descriptionUsed;
        if (itemDesc && itemDesc.trim()) {
          const cleanDesc = itemDesc.trim().replace(/\r?\n/g, " ");
          lines.push(`  ↳ [الوصف : ${cleanDesc} ]`);
        }

        return lines.join("\n");
      }).join("\n");

      let messageParts = [
        `🛵 طلب توصيل جديد\n`,
        `👤 الاسم: ${customerName}\n`,
        `📞 رقم الهاتف: ${phone}\n`,
        `📍 العنوان: ${address}\n`,
      ];

      if (height) {
        messageParts.push(`📏 الطول: ${height} سم\n`);
      }
      if (weight) {
        messageParts.push(`⚖️ الوزن: ${weight} كغم\n`);
      }

      messageParts.push(`📦 المنتجات المطلوبة:\n${itemBlocks}\n`);
      messageParts.push(`💵 المجموع الفرعي: ${subtotal.toFixed(2)} د.أ\n`);

      if (appliedPromo && discountAmount > 0) {
        messageParts.push(`🏷️ كود الخصم (${appliedPromo.promoCode} - ${discountLabel}): -${discountAmount.toFixed(2)} د.أ\n`);
      }

      messageParts.push(`🚚 رسوم التوصيل: ${deliveryFee.toFixed(2)} د.أ\n`);
      messageParts.push(`💰 الإجمالي النهائي: ${finalTotal.toFixed(2)} د.أ\n\n`);
      messageParts.push(`✨ تم الإرسال من موقع البيلسان أونلاين`);

      const orderText = messageParts.join("\n");
      const whatsappURL = buildWhatsAppLink({ message: orderText });

      await axiosClient.post("/api/orders", {
        type: "delivery",
        customerName,
        phone,
        address,
        height,
        weight,
        items: cartItems.map(({ lineId, ...item }) => {
          const orderItem = { ...item };
          // Use configuredPrice as the item price for the order
          if (orderItem.configuredPrice != null) {
            orderItem.price = orderItem.configuredPrice;
          }
          return orderItem;
        }),
        deliveryFee,
        discountAmount,
        promoCode: appliedPromo?.promoCode || "",
        totalPrice: finalTotal,
        notes: orderDetails,
      });

      clearCart();
      reset();
      sessionStorage.removeItem("applied_promo_code");
      showToast(t("deliveryPage.toast.success"), "success");
      window.location.assign(whatsappURL);
    } catch (error) {
      console.error(error);
      if (error.response?.data?.code === "STOCK_UNAVAILABLE") {
        setStockError(error.response.data.message);
      } else {
        showToast(t("deliveryPage.toast.error"), "error");
      }
    }
  };

  return (
    <section className="relative overflow-hidden py-16">
      <div
        className="absolute inset-0 bg-[url('/assets/background-floral.png')] bg-no-repeat bg-right-bottom bg-contain opacity-0 pointer-events-none animate-floralFade"
        aria-hidden="true"
      />
      <div className="relative mx-auto max-w-4xl px-6">
        {/* Checkout Step Progress Bar */}
        <div className="mb-8 rounded-3xl border border-white/10 bg-neutral-900/80 p-4 shadow-xl backdrop-blur-xl">
          <div className="flex items-center justify-between max-w-lg mx-auto text-xs font-bold text-white">
            <div className="flex items-center gap-2 text-emerald-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 ring-2 ring-emerald-500">1</span>
              <span>سلة التسوق</span>
            </div>
            <div className="h-0.5 flex-1 mx-3 bg-gradient-to-r from-emerald-500 to-primary-500" />
            <div className="flex items-center gap-2 text-primary-400">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-500/20 ring-2 ring-primary-500">2</span>
              <span>بيانات التوصيل</span>
            </div>
            <div className="h-0.5 flex-1 mx-3 bg-white/20" />
            <div className="flex items-center gap-2 text-white/50">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10">3</span>
              <span>تأكيد الواتساب</span>
            </div>
          </div>
        </div>

        <section className="glass-card p-10">
          <div className="flex flex-col gap-8 md:flex-row">
            <div
              className={`w-full space-y-6 ${isRTL ? "text-right md:text-right" : "text-left md:text-left"} md:w-2/5`}
            >
              <h2 className="text-2xl font-bold text-white">{t("deliveryPage.stepsTitle")}</h2>
              <div className="space-y-4">
                {steps.map((text, index) => (
                  <div
                    key={`delivery-step-${index}`}
                    className={`flex items-start gap-3 ${isRTL ? "text-right" : "text-left"}`}
                  >
                    {(() => {
                      const StepIcon = stepIcons[index] || TruckIcon;
                      return (
                        <span className="mt-2 shrink-0 rounded-full bg-secondary-500/20 p-2 text-secondary-200">
                          <StepIcon className="h-4 w-4" />
                        </span>
                      );
                    })()}
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-purple-500 to-purple-700 text-base font-bold text-white shadow-lg shadow-purple-900/30">
                      {index + 1}
                    </div>
                    <p className="text-sm text-gray-300 md:text-base">{text}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="w-full space-y-6 md:w-3/5">
              <div>
                <h1 className="text-3xl font-bold text-white">{t("nav.delivery")}</h1>
                <p className="mt-2 text-sm text-white/70">{t("deliveryNote")}</p>
              </div>
              {stockError && <div ref={stockErrorRef} role="alert" className="mb-4 rounded-2xl border border-rose-400/50 bg-rose-950/70 p-4 text-sm text-rose-100"><p>{stockError}</p><button type="button" onClick={openCart} className="mt-2 font-bold underline">{isRTL ? "فتح السلة وتعديلها" : "Open and edit cart"}</button></div>}
              <form
                className={`grid gap-5 ${isRTL ? "text-right" : "text-left"}`}
                onSubmit={handleSubmit(onSubmit)}
              >
                <div>
                  <label className="mb-2 block text-sm font-medium text-white/80">{t("forms.name")} <span className="text-rose-400">*</span></label>
                  <input
                    {...register("customerName", { required: true })}
                    className={`w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary-300 ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  />
                  {formState.errors.customerName && (
                    <span className="mt-1 block text-xs text-rose-300">{t("forms.required")}</span>
                  )}
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-white/80">{t("forms.phone")} <span className="text-rose-400">*</span></label>
                  <input
                    {...register("phone", { required: true })}
                    className={`w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary-300 ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  />
                  {formState.errors.phone && (
                    <span className="mt-1 block text-xs text-rose-300">{t("forms.required")}</span>
                  )}
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-white/80">{t("forms.address")} <span className="text-rose-400">*</span></label>
                  <textarea
                    {...register("address", { required: true })}
                    rows="2"
                    className={`w-full rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-primary-300 ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  />
                  {formState.errors.address && (
                    <span className="mt-1 block text-xs text-rose-300">{t("forms.required")}</span>
                  )}
                </div>

                {/* Height & Weight Fields */}
                <div className="rounded-2xl border border-secondary-400/30 bg-purple-950/40 p-4 space-y-3">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-secondary-200">
                        {t("forms.height")} <span className="text-rose-400">*</span>
                      </label>
                      <input
                        {...register("height", { required: true })}
                        placeholder={t("forms.heightPlaceholder")}
                        className={`w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-secondary-300 ${
                          isRTL ? "text-right" : "text-left"
                        }`}
                      />
                      {formState.errors.height && (
                        <span className="mt-1 block text-xs text-rose-300">{t("forms.required")}</span>
                      )}
                    </div>
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-secondary-200">
                        {t("forms.weight")} <span className="text-rose-400">*</span>
                      </label>
                      <input
                        {...register("weight", { required: true })}
                        placeholder={t("forms.weightPlaceholder")}
                        className={`w-full rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-secondary-300 ${
                          isRTL ? "text-right" : "text-left"
                        }`}
                      />
                      {formState.errors.weight && (
                        <span className="mt-1 block text-xs text-rose-300">{t("forms.required")}</span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs font-medium text-pink-200/90 leading-relaxed">
                    💡 {t("forms.sizeNote")}
                  </p>
                </div>

                {/* Promo Code Input Box */}
                <div className="rounded-2xl border border-white/10 bg-black/30 p-4 space-y-2">
                  <label className="block text-xs font-bold text-white/80 flex items-center gap-1.5">
                    <SparkleIcon className="h-4 w-4 text-amber-400" />
                    هل لديك كود خصم؟ (Promo Code)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value)}
                      placeholder="أدخل كود الخصم (مثال: BAYSAN20)"
                      disabled={!!appliedPromo || validatingPromo}
                      className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-primary-400 uppercase font-mono"
                    />
                    {appliedPromo ? (
                      <button
                        type="button"
                        onClick={handleRemovePromo}
                        className="px-4 py-2 rounded-xl bg-red-500/20 text-red-300 border border-red-500/30 text-xs font-semibold hover:bg-red-500/30 transition whitespace-nowrap"
                      >
                        إلغاء الخصم
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleApplyPromo()}
                        disabled={validatingPromo || !promoCodeInput.trim()}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-primary-600 to-pink-600 text-white text-xs font-semibold hover:opacity-90 transition disabled:opacity-50 whitespace-nowrap"
                      >
                        {validatingPromo ? "جاري التحقق..." : "تطبيق الخصم"}
                      </button>
                    )}
                  </div>
                  {appliedPromo && (
                    <p className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                      ✓ تم تطبيق كود الخصم ({appliedPromo.promoCode}) - تم خصم {discountLabel} (-{discountAmount.toFixed(2)} د.أ)
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-2 block text-sm text-white/70">{t("forms.details")}</label>
                  <textarea
                    name="details"
                    value={orderDetails}
                    readOnly
                    dir={isRTL ? "rtl" : "ltr"}
                    rows={4}
                    className={`w-full resize-none rounded-2xl border border-purple-400/20 bg-purple-950/40 px-4 py-3 text-sm text-white ${
                      isRTL ? "text-right" : "text-left"
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-2xl bg-gradient-to-r from-purple-600 via-secondary-500 to-pink-500 py-3.5 text-base font-semibold text-white shadow-lg shadow-purple-900/30 transition-transform hover:scale-[1.02]"
                  disabled={formState.isSubmitting}
                >
                  {formState.isSubmitting ? t("forms.submitting") : t("forms.submitDelivery")}
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
};

export default Delivery;
