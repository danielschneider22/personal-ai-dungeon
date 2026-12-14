"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Settings } from "lucide-react";
import InputBox from "./components/InputBox";
import MessageList from "./components/MessageList";
import SettingsPanel from "./components/SettingsPanel";
import { Character, Message } from "./components/types";
import { onAuthStateChanged, User } from "firebase/auth";
import SignIn from "./components/SignIn";
import { auth } from "@/firebase";
import { updateSummarizeList, uploadBase64Image } from "./utils/firebase_api";
import { getImage, getImageOfEvents } from "./utils/api";
import { NUM_SUMMARIZE_MESSAGES } from "@/lib/consts";
import { useAdmin } from "./utils/adminContext";

const RPGConversation: React.FC = () => {
  const { isAdmin } = useAdmin();
  const [user, setUser] = useState<User | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [adventureTitle, setAdventureTitle] = useState<string>("");
  const [aiInstructions, setAiInstructions] = useState<string>(
    process.env.NEXT_PUBLIC_STORY_PROMPT_PC!,
  );
  const [plotEssentials, setPlotEssentials] = useState<string>("");
  const [adventures] = useState<string[]>([
    "Current Adventure",
    "New Adventure 1",
    "New Adventure 2",
  ]);
  const [isInputVisible, setIsInputVisible] = useState<boolean>(false);
  const [imageLoadingId, setImageLoadingId] = useState<string | number | null>(null);
  const [summary, setSummary] = useState("");
  const [summaryList, setSummaryList] = useState<string[]>([]);
  const [summarizePrompt, setSummarizePrompt] = useState(
    process.env.NEXT_PUBLIC_SUMMARIZE_PROMPT_PC,
  );
  const [adventureId, setAdventureId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        // User is signed in
        setUser(user);
      } else {
        // User is not signed in
        setUser(null);
      }
    });

    // Cleanup the listener on component unmount
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (
      messages.filter(
        (message) => message.sender === "user" && !message.summarized,
      ).length >= NUM_SUMMARIZE_MESSAGES &&
      !isLoading
    ) {
      handleSummarize();
    }
  }, [messages]);

  const handleSubmit = async (input: string, newMessages?: Message[]) => {
    if (!input.trim()) return;

    const myMessages = newMessages || messages;

    const newPlayerMessage: Message = {
      id: myMessages.length + 1,
      text: input,
      sender: "user",
    };

    setMessages((prev) => [...prev, newPlayerMessage]);
    setIsLoading(true);
    setMessages((prev) => [...prev, { sender: "assistant", text: "", id: -1 }]);
    setIsInputVisible(false);

    let limitedMessages = myMessages.filter((message) => !message.summarized);
    if (limitedMessages.length < 6) {
      limitedMessages = myMessages.slice(-6).map((m) => ({
        ...m,
        text: m.summarized
          ? `(TEXT ALREADY SUMMARIZED BUT HERE FOR CONTEXT OF STORY)${m.text}`
          : m.text,
      }));
    }

    const curatedMessages = limitedMessages.map((message) => ({
      role: message.sender,
      content: message.text,
    }));

    const json = {
      model: "@preset/open-content",
      messages: [
        {
          role: "system",
          content: aiInstructions,
        },
        {
          role: "system",
          content: `Starting story context: ${plotEssentials}"`,
        },
        ...(summary
          ? [
              {
                role: "system",
                content:
                  "Summary of the events that have happened so far: " + summary,
              },
            ]
          : []),
        ...(characters.length
          ? [
              {
                role: "system",
                content:
                  "Characters in the story with their traits, goals, and description. Use these to dictate their behavior in the story" +
                  characters
                    .filter((character) => !character.mainCharacter)
                    .map((character) => {
                      let combinedString = "Name: " + character.name + "\n";
                      combinedString =
                        combinedString +
                        "Goals: " +
                        character.goals.join(", ") +
                        "\n";
                      combinedString =
                        combinedString +
                        "Traits: " +
                        character.traits.join(", ") +
                        "\n";
                      combinedString =
                        combinedString +
                        "Description: " +
                        character.description +
                        "\n";
                      return combinedString;
                    })
                    .join(" ||| "),
              },
            ]
          : []),
        ...curatedMessages,
        {
          role: "user",
          content: input,
        },
      ],
    };
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_OPEN_SEARCH_API_TOKEN}`,
        },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      const aiReply = data.choices[0].message.content;

      setMessages((prev) => [
        ...prev.slice(0, -1),
        { sender: "assistant", text: aiReply, id: data.id },
      ]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  async function handleSummarize() {
    const nonSummarizedMessages = messages
      .filter((message) => !message.summarized)
      .map((message) => ({
        role: message.sender,
        content: message.text,
      }));
    const json = {
      model: "@preset/open-content",
      messages: [
        {
          role: "system",
          content: aiInstructions,
        },
        ...(summary
          ? [
              {
                role: "system",
                content:
                  "Summary of the events that have happened so far: " + summary,
              },
            ]
          : []),
        ...nonSummarizedMessages,
        {
          role: "user",
          content: summarizePrompt,
        },
      ],
    };
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_OPEN_SEARCH_API_TOKEN}`,
        },
        body: JSON.stringify(json),
      });
      const data = await res.json();
      const aiReply = data.choices[0].message.content;

      setMessages((prev) => {
        return prev.map((message) => {
          return {
            ...message,
            summarized: true,
          };
        });
      });
      setSummary(aiReply);
      await updateSummarizeList(
        adventureId!,
        user!.uid,
        summaryList || [],
        aiReply,
      );
      setSummaryList([...(summaryList || []), aiReply]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  }

  const handleContinue = () => {
    handleSubmit("Continue the story...");
  };

  const handleRetry = () => {
    const text = messages[messages.length - 2].text;
    const newMessages = messages.slice(0, messages.length - 2);
    setMessages(newMessages);
    handleSubmit(text, newMessages);
  };

  const handleUndo = () => {
    setMessages((prev) => prev.slice(0, -2));
  };

  const handleGenerateImage = async () => {
    const currMessage = messages[messages.length - 1];
    if (
      !currMessage ||
      currMessage.sender !== "assistant" ||
      !currMessage.text ||
      isLoading ||
      imageLoadingId !== null
    ) {
      return;
    }
    setImageLoadingId(currMessage.id);
    try {
      let caption = currMessage.caption;
      let imgDesc = currMessage.imageDesc;
      if (!caption || !imgDesc) {
        ({ imageDesc: imgDesc, caption } = await getImageOfEvents(
          messages,
          summary,
        ));
      }
      const imgStr = await getImage(imgDesc!, isAdmin);
      const imgUrl = await uploadBase64Image(
        imgStr,
        "image/png",
        `messages`,
        String(currMessage.id),
        adventureId!,
      );

      setMessages((prev) =>
        prev.map((message) =>
          message.id === currMessage.id
            ? { ...message, image: imgUrl, caption, imageDesc: imgDesc }
            : message,
        ),
      );
    } catch (error) {
      console.error(error);
    } finally {
      setImageLoadingId(null);
    }
  };

  const toggleSettings = () => {
    setIsSettingsOpen(!isSettingsOpen);
  };

  const toggleInput = () => {
    setIsInputVisible(!isInputVisible);
  };

  return (
    <>
      {user && (
        <div className="flex flex-col h-screen bg-gray-900 text-gray-100 font-serif relative">
          <div className="fixed top-2 right-2 z-50 flex items-center space-x-2">
            <span
              className={`h-3 w-3 rounded-full ${
                isAdmin ? "bg-green-500" : "bg-red-500"
              }`}
              title={isAdmin ? "Admin mode" : "Not admin mode"}
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleSettings}
              className="rounded-full p-1 hover:bg-gray-700 text-white"
            >
              <Settings className="h-6 w-6" />
            </Button>
          </div>
          <MessageList
            messages={messages}
            imageLoadingId={imageLoadingId}
            isLoading={isLoading}
          />
          <InputBox
            isInputVisible={isInputVisible}
            toggleInput={toggleInput}
            handleSubmit={handleSubmit}
            handleContinue={handleContinue}
            handleRetry={handleRetry}
            handleUndo={handleUndo}
            handleRedrawImage={handleGenerateImage}
            messages={messages}
          />
          <SettingsPanel
            isSettingsOpen={isSettingsOpen}
            toggleSettings={toggleSettings}
            adventureTitle={adventureTitle}
            setAdventureTitle={setAdventureTitle}
            aiInstructions={aiInstructions}
            setAiInstructions={setAiInstructions}
            summary={summary}
            setSummary={setSummary}
            plotEssentials={plotEssentials}
            setPlotEssentials={setPlotEssentials}
            adventures={adventures}
            messages={messages}
            characters={characters}
            setCharacters={setCharacters}
            setMessages={setMessages}
            setUser={setUser}
            user={user}
            adventureId={adventureId}
            setAdventureId={setAdventureId}
            summarizePrompt={summarizePrompt!}
            setSummarizePrompt={setSummarizePrompt}
            summaryList={summaryList}
            setSummaryList={setSummaryList}
          />
        </div>
      )}
      {!user && <SignIn setUser={setUser} />}
    </>
  );
};

export default RPGConversation;
