# Third Party Brand Trademark Statement — BRAND-DISCLAIMER.md

> The 149 brand visual specifications under this directory (`design-systems/`) are only used as a visual style reference for the AI ​​design agent and **do not represent official cooperation or authorization relationships with each brand**.

---

## 1. Declaration scope

The `DESIGN.md` file contained in each subdirectory under `design-systems/` (such as `apple/` / `linear-app/` / `stripe/` / `notion/`, etc.) is a **third-party unofficial interpretation** compiled based on publicly observable brand visual characteristics (product official website screenshots, marketing materials, public brand guidelines, etc.).

---

## 2. Trademark ownership

The following brand names and their related trademarks, logos, fonts, color schemes, etc. **are the property of their respective owners**:

```
(In alphabetical order, only the more common ones are listed)
agentic · airbnb · airtable · ant · apple · application · arc · artistic ·
atelier-zero · bento · binance · bmw · bmw-m · bold · brutalism · bugatti ·
canva · chatgpt · claude · codepen · coinbase · cursor · dribbble · figma ·
glassmorphism · github · google · ibm · linear-app · linkedin · loom · meta ·
microsoft · midjourney · netflix · notion · openai · perplexity · raycast ·
react · spotify · stripe · supabase · tailwind · tencent · tesla · vercel ·
vue · webflow · zoom · ... 
```

**Full list of 149 brands** available via `ls design-systems/`.

---

## 3. Boundary of legal use

When using `design-systems/<brand>/DESIGN.md` to generate a design draft, **allow**:

- ✅ Use the brand’s visual style as an aesthetic reference (color, font, spacing and other design language levels)
- ✅ Used during internal design exploration/learning/prototyping stages
- ✅ Generate design drafts with "similar style but different content" (without confusing product identity)

**prohibit**:

- ❌ **Directly use the brand’s logo/trademark/registered mark** in the generated design draft (unless authorized)
- ❌ Publish the generated design draft to the outside world in the name of the brand (for example, make a draft using the Linear visual style, but put the Linear brand name on it and say it is a Linear product)
- ❌ Used for illegal purposes such as counterfeiting, confusion, and fraud**
- ❌ For products that are in **direct commercial competition** with the brand and may cause confusion in the market

---

## 4. Hard rules for Agent output

When `TASK_ROUTER` selects a `design-systems/<brand>/` as the visual source for this task, the generated HTML must be:

1. **Add a line of attribution** in the footer or HTML comment, for example:
   ```html
   <!-- Style inspired by [Brand Name], not affiliated. -->
   ```
   Or display it in the small font area of ​​the page footer:
   ```
   Style inspired by [Brand Name] · Not an official [Brand] product.
   ```

2. **The brand’s logo/trademark may not be used in the visible area of ​​the design draft** unless the user clearly proves that he or she has legal authorization

3. **If the user requests to generate content involving the brand, the Agent must proactively prompt**:
   ```
   Reminder: You are using the visual style of [Brand] as a reference, but the generated manuscript is not [Brand]
   Official product. Please do not claim that this is a [Brand] design.
   ```

---

## 5. Dispute handling

If the owner of [Brand] believes that the content of this repository `design-systems/<brand>/` has been used inappropriately or requests removal:

1. Contact the maintainer of this repository through GitHub Issue or this repository
2. The maintainer will respond and remove the corresponding content within **7 working days**
3. There will be no legal confrontation - this is a personal/study/design reference arrangement, respecting the demands of the brand

---

## 6. Acknowledgments

Book `design-systems/` The initial content of the directory comes from open source projects [open-design.ai](https://github.com/OpenCoworkAI/open-codesign),follow MIT protocol. detailed attribution See [`../NOTICE.md`](../NOTICE.md).

---

**Version**: v1.0
**Effective Date**: 2026-05-18
**Maintenance**: When adding a new brand, please check and update the "Trademark Ownership" list and "Legal Use Boundary" clauses of this statement
