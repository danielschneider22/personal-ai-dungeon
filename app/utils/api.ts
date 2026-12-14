import { Message } from "../components/types";

export async function getImage(
  prompt: string | string[],
  isAdmin: boolean,
): Promise<string> {
  const systemPrompt = isAdmin
    ? process.env.NEXT_PUBLIC_IMAGE_GEN_PROMPT
    : process.env.NEXT_PUBLIC_IMAGE_GEN_PROMPT_PC;

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.NEXT_PUBLIC_OPEN_SEARCH_API_TOKEN}`,
    },
    body: JSON.stringify({
      model: "@preset/open-content-image",
      messages: [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        {
          role: "user",
          content: `Generate an image of this scene: ${
            typeof prompt === "string" ? prompt : prompt.join(", ")
          }`,
        },
      ],
    }),
  });
  const data = await res.json();
  const imageUrl: string | undefined =
    data.choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!imageUrl) {
    throw new Error(
      `No image returned from OpenRouter: ${JSON.stringify(data.error ?? data)}`,
    );
  }
  // OpenRouter returns a data URL ("data:image/png;base64,..."); strip the prefix.
  return imageUrl.replace(/^data:[^;]+;base64,/, "");
}

export const getImageOfEvents = async (
  messages: Message[],
  summary: string,
): Promise<{ imageDesc: string; caption: string }> => {
  const storyMessages = messages.filter((message) => message.text);
  let limitedMessages = storyMessages.filter((message) => !message.summarized);
  // Same as the main story request: if fewer than 6 unsummarized messages
  // remain, fall back to the last 6 so there is still recent context.
  if (limitedMessages.length < 6) {
    limitedMessages = storyMessages.slice(-6).map((m) => ({
      ...m,
      text: m.summarized
        ? `(TEXT ALREADY SUMMARIZED BUT HERE FOR CONTEXT OF STORY)${m.text}`
        : m.text,
    }));
  }
  const recentMessages = limitedMessages
    .map((message) => ({
      role: message.sender,
      content: message.text,
    }));
  const json = {
    model: "@preset/open-content",
    messages: [
      ...(summary
        ? [
            {
              role: "system",
              content: "Summary of the story so far: " + summary,
            },
          ]
        : []),
      ...recentMessages,
      {
        role: "user",
        content: `Based on the most recent part of the story, plan a single image that illustrates it. Return two things:

1. imageDesc: a detailed visual description that will be sent to an image generator, which knows nothing about the story. Describe only what can be seen: who or what is in the scene, their appearance, clothing, pose and action, the setting, lighting and mood. Do not use character names, place names or story terms; describe them visually instead.
2. caption: a caption for the image in the context of the story, using character names, place names and why the moment matters. A paragraph or less.

Example:
{"imageDesc": "A small crimson bird with long tail feathers soaring upward through ash-filled air toward the glowing rim of a smoking volcano, a rolled parchment clutched in its talons, dramatic orange light from below, dark storm clouds overhead", "caption": "Ashay, Jasor's loyal pet, flies to the top of Mount Drawstor to deliver word of his master's capture."}

Return only a JSON object with the keys imageDesc and caption, with no other text.`,
      },
    ],
  };
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.NEXT_PUBLIC_OPEN_SEARCH_API_TOKEN}`,
    },
    body: JSON.stringify(json),
  });
  const data = await res.json();
  const content: string | undefined = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(
      `No image description returned: ${JSON.stringify(data.error ?? data)}`,
    );
  }
  // Pull the JSON object out even if the model wraps it in code fences or text.
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  try {
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : content);
    if (parsed.imageDesc) {
      return {
        imageDesc: String(parsed.imageDesc).trim(),
        caption: String(parsed.caption || parsed.imageDesc).trim(),
      };
    }
  } catch {
    // fall through to using the raw text
  }
  return { imageDesc: content.trim(), caption: content.trim() };
};
