"use client";
import React, { useState } from "react";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { chatSession } from "@/utils/GeminiAIModal";
import { LoaderCircle, AlertCircle } from "lucide-react";
import { db } from "@/utils/db";
import { MockInterview } from "@/utils/schema";
import { v4 as uuidv4 } from "uuid";
import { useUser } from "@clerk/nextjs";
import moment from "moment";
import { useRouter } from "next/navigation";

const AddNewInterview = () => {
  const [openDialog, setOpenDialog] = useState(false);
  const [jobPosition, setJobPosition] = useState("");
  const [jobDesc, setJobDesc] = useState("");
  const [jobExperience, setJobExperience] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const { user } = useUser();
  const router = useRouter();

  //   const onSubmit = async (e) => {
  //     e.preventDefault();
  //     if (loading) return; // prevent double submit

  //     // Reset previous error
  //     setError(null);
  //     setLoading(true);

  //     try {
  //       console.log(jobPosition, jobDesc, jobExperience);

  //       const InputPrompt = `
  // Job Positions: ${jobPosition}, 
  // Job Description: ${jobDesc}, 
  // Years of Experience: ${jobExperience}. 
  // Based on this information, please provide 5 interview questions with answers in JSON format, ensuring "Question" and "Answer" are fields in the JSON.
  // `;

  //       // --- AI Call with error handling ---
  //       let result;
  //       try {
  //         result = await chatSession.sendMessage(InputPrompt);
  //       } catch (apiError) {
  //         console.error("Gemini API Error:", apiError);
  //         // Handle 503 or any other fetch error
  //         if (apiError.message?.includes("503") || apiError.status === 503) {
  //           throw new Error("The AI service is currently busy (503). Please try again in a few moments.");
  //         }
  //         throw new Error("Failed to generate questions. Please check your network and try again.");
  //       }

  //       const rawText = result.response.text();

  //       // Extract JSON from markdown fences
  //       const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
  //       const cleaned = fenceMatch ? fenceMatch[1].trim() : rawText.replace(/```json|```/g, "").trim();

  //       let parsed;
  //       try {
  //         parsed = JSON.parse(cleaned);
  //       } catch (parseError) {
  //         console.error("JSON Parse Error:", parseError, "\nRaw response:", rawText);
  //         throw new Error("AI returned an invalid response. Please try again.");
  //       }

  //       const MockJsonResp = JSON.stringify(parsed);
  //       console.log("Parsed AI response:", parsed);

  //       // --- Database insert ---
  //       const resp = await db
  //         .insert(MockInterview)
  //         .values({
  //           mockId: uuidv4(),
  //           jsonMockResp: MockJsonResp,
  //           jobPosition: jobPosition,
  //           jobDesc: jobDesc,
  //           jobExperience: jobExperience,
  //           createdBy: user?.primaryEmailAddress?.emailAddress,
  //           createdAt: moment().format("YYYY-MM-DD"),
  //         })
  //         .returning({ mockId: MockInterview.mockId });

  //       console.log("Inserted ID:", resp);

  //       if (resp && resp[0]?.mockId) {
  //         setOpenDialog(false);
  //         router.push("/dashboard/interview/" + resp[0].mockId);
  //       } else {
  //         throw new Error("Failed to save interview to database.");
  //       }
  //     } catch (err) {
  //       setError(err.message);
  //       console.error("Submission Error:", err);
  //     } finally {
  //       setLoading(false);
  //     }
  //   };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    setError(null);
    setLoading(true);

    try {
      console.log(jobPosition, jobDesc, jobExperience);

      const InputPrompt = `
Job Positions: ${jobPosition}, 
Job Description: ${jobDesc}, 
Years of Experience: ${jobExperience}. 
Based on this information, please provide 5 interview questions with answers in JSON format, ensuring "Question" and "Answer" are fields in the JSON.

**IMPORTANT:** Return ONLY a valid JSON array of objects. Do NOT include any extra text, explanations, or markdown formatting. Example:
[
  {"Question": "What is React?", "Answer": "React is a JavaScript library for building UIs."},
  ...
]
`;

      let result;
      try {
        result = await chatSession.sendMessage(InputPrompt);
      } catch (apiError) {
        console.error("Gemini API Error:", apiError);
        throw new Error(apiError.message?.includes("503")
          ? "AI service is busy (503). Please try again in a few moments."
          : "Failed to generate questions. Check your network and try again.");
      }

      const rawText = result.response.text();
      console.log("Raw AI response:", rawText); // DEBUG: see what AI returns

      // ----- Extract JSON using multiple strategies -----
      let cleaned = null;

      // Strategy 1: Extract from ```json ... ``` or ``` ... ```
      const fenceMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (fenceMatch) {
        cleaned = fenceMatch[1].trim();
      } else {
        // Strategy 2: Find first '[' and last ']' to extract array
        const firstBracket = rawText.indexOf('[');
        const lastBracket = rawText.lastIndexOf(']');
        if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
          cleaned = rawText.substring(firstBracket, lastBracket + 1);
        } else {
          // Strategy 3: treat entire response as JSON (maybe it's pure JSON)
          cleaned = rawText.trim();
        }
      }

      if (!cleaned || cleaned.length === 0) {
        throw new Error("No JSON-like content found in AI response.");
      }

      // Parse JSON
      let parsed;
      try {
        parsed = JSON.parse(cleaned);
      } catch (parseErr) {
        console.error("JSON parse error on cleaned string:", cleaned);
        throw new Error(`AI returned invalid JSON. Raw response (first 200 chars): ${rawText.substring(0, 200)}`);
      }

      // Validate structure: should be an array with objects containing "Question" and "Answer"
      if (!Array.isArray(parsed)) {
        throw new Error("AI response is not an array. Expected 5 questions.");
      }
      if (parsed.length === 0) {
        throw new Error("AI returned an empty array.");
      }
      // Check first item for required fields
      const firstItem = parsed[0];
      if (!firstItem || typeof firstItem.Question === 'undefined' || typeof firstItem.Answer === 'undefined') {
        throw new Error("AI response missing 'Question' or 'Answer' fields. Received: " + JSON.stringify(firstItem));
      }

      const MockJsonResp = JSON.stringify(parsed);
      console.log("Validated AI response:", parsed);

      // --- Database insert ---
      const resp = await db
        .insert(MockInterview)
        .values({
          mockId: uuidv4(),
          jsonMockResp: MockJsonResp,
          jobPosition: jobPosition,
          jobDesc: jobDesc,
          jobExperience: jobExperience,
          createdBy: user?.primaryEmailAddress?.emailAddress,
          createdAt: moment().format("YYYY-MM-DD"),
        })
        .returning({ mockId: MockInterview.mockId });

      console.log("Inserted ID:", resp);

      if (resp && resp[0]?.mockId) {
        setOpenDialog(false);
        router.push("/dashboard/interview/" + resp[0].mockId);
      } else {
        throw new Error("Failed to save interview to database.");
      }
    } catch (err) {
      setError(err.message);
      console.error("Submission Error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div
        className="p-10 rounded-lg border bg-secondary hover:scale-105 hover:shadow-sm transition-all cursor-pointer"
        onClick={() => {
          setError(null);
          setOpenDialog(true);
        }}
      >
        <h2 className="text-lg text-center">+ Add New</h2>
      </div>

      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-2xl">
              Tell us more about your job interview
            </DialogTitle>
            <DialogDescription>
              <form onSubmit={onSubmit}>
                <div className="my-3">
                  <h2>
                    Add details about your job position, job description, and
                    years of experience.
                  </h2>

                  <div className="mt-7 my-3">
                    <label className="text-black">Job Role / Job Position</label>
                    <Input
                      className="mt-1"
                      placeholder="Ex. Full Stack Developer"
                      required
                      value={jobPosition}
                      onChange={(e) => setJobPosition(e.target.value)}
                    />
                  </div>

                  <div className="my-5">
                    <label className="text-black">
                      Job Description / Tech Stack (In Short)
                    </label>
                    <Textarea
                      className="placeholder-opacity-50"
                      placeholder="Ex. React, Angular, Node.js, MySQL, NoSQL, Python"
                      required
                      value={jobDesc}
                      onChange={(e) => setJobDesc(e.target.value)}
                    />
                  </div>

                  <div className="my-5">
                    <label className="text-black">Years of Experience</label>
                    <Input
                      className="mt-1"
                      placeholder="Ex. 5"
                      max="50"
                      type="number"
                      required
                      value={jobExperience}
                      onChange={(e) => setJobExperience(e.target.value)}
                    />
                  </div>

                  {/* Error message display */}
                  {error && (
                    <div className="my-4 p-3 bg-red-50 border border-red-200 rounded-md flex items-start gap-2 text-red-700">
                      <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
                      <span className="text-sm">{error}</span>
                    </div>
                  )}
                </div>

                <div className="flex gap-5 justify-end">
                  <Button
                    type="button"
                    variant="ghost" // fixed typo: "goast" → "ghost"
                    onClick={() => setOpenDialog(false)}
                    disabled={loading}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={loading}>
                    {loading ? (
                      <>
                        <LoaderCircle className="animate-spin mr-2" />
                        Generating From AI
                      </>
                    ) : (
                      "Start Interview"
                    )}
                  </Button>
                </div>
              </form>
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AddNewInterview;