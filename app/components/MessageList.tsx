import { useRef, useEffect, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import MessageComponent from "./Message";
import { Message } from "./types";

interface MessageListProps {
  messages: Message[];
  imageLoadingId: string | number | null;
  isLoading: boolean;
}

const MessageList: React.FC<MessageListProps> = ({
  messages,
  imageLoadingId,
  isLoading,
}) => {
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const lastMessageRef = useRef<HTMLDivElement>(null);
  const [prevMessageCount, setPrevMessageCount] = useState(messages.length);
  const prevIsLoading = useRef(isLoading);

  useEffect(() => {
    if (
      (messages.length !== prevMessageCount ||
        (isLoading === false && prevIsLoading.current === true)) &&
      scrollAreaRef.current &&
      lastMessageRef.current
    ) {
      // Scroll the scroll area such that the top of the last message aligns with the top of the scroll area
      scrollAreaRef.current.children[1].scrollTop =
        lastMessageRef.current.offsetTop;
    }
    setPrevMessageCount(messages.length);
  }, [messages, isLoading]);

  useEffect(() => {
    prevIsLoading.current = isLoading;
  }, [isLoading]);

  return (
    <ScrollArea className="flex-grow p-4" ref={scrollAreaRef}>
      <div className="max-w-2xl mx-auto space-y-4">
        {messages.map((message, index) => (
          <MessageComponent
            key={message.id}
            message={message}
            isImageLoading={imageLoadingId === message.id}
            isLoading={isLoading}
            index={index}
            messages={messages}
            ref={index === messages.length - 1 ? lastMessageRef : null} // Attach ref to the last message
          />
        ))}
      </div>
    </ScrollArea>
  );
};

export default MessageList;
