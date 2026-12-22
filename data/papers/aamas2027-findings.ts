import type { PaperDetail } from "./types";

/**
 * The sizes of the data sets are fine to show; they come from the paper's setup
 * section. No results here before the final paper (camera-ready, 2027-01-25): no counts
 * of confirmed advisories, no comparison with other tools, no sentence that
 * states the finding. When they are ready, add a chapter and drop `notice`.
 */
export const aamas2027Findings: PaperDetail = {
  description:
    "How much does the LLM add when an AI pipeline proves that a vulnerability is real? The question, the DeltaPoV pipeline and the test method, in plain words.",
  intro: {
    en: "AI tools can now write proofs that a software bug is real. But how much of that work needs the AI? We replace the AI with plain code, one job at a time, and compare.",
    vi: "Các công cụ AI giờ có thể viết bằng chứng cho thấy một lỗi phần mềm là có thật. Nhưng bao nhiêu phần của việc đó thực sự cần đến AI? Chúng tôi thay AI bằng code thường, từng việc một, rồi so sánh.",
  },
  // The first part of the paper's abstract, lightly shortened. Put the full abstract
  // here with the final paper.
  summary: {
    en: "Agentic pipelines use large language models (LLMs) to reproduce disclosed software vulnerabilities by generating a proof of vulnerability (PoV), an input that makes the defect observable. These systems are typically evaluated by an overall success rate, which does not separate how much success comes from the LLM and how much from the defect classes themselves. We examine this question on a pipeline for npm packages that takes an advisory's fix commit and vulnerable version as input. A script runs a plan-implement-execute-reflect loop, and a single LLM plays three roles: it states which inputs should trigger the defect (constraint), writes concrete inputs (input writing), and repairs failed attempts (repair). For each role we replace the LLM with a deterministic control, code that does the same job without an LLM. A PoV counts only if it triggers the defect on the vulnerable version and fails on the patched one.",
    vi: "Các pipeline dạng agent dùng mô hình ngôn ngữ lớn (LLM) để tái hiện những lỗ hổng phần mềm đã công bố, bằng cách tạo ra một proof of vulnerability (PoV), tức là một input làm cho lỗi bộc lộ ra. Các hệ thống này thường được đánh giá bằng một tỉ lệ thành công chung, và con số đó không tách được bao nhiêu phần thành công đến từ LLM, bao nhiêu phần đến từ chính các loại lỗi. Chúng tôi xem xét câu hỏi này trên một pipeline cho các package npm, nhận đầu vào là fix commit và phiên bản có lỗ hổng của một advisory. Một script chạy vòng lặp plan-implement-execute-reflect, trong đó một LLM duy nhất đảm nhận ba vai trò: nêu những input nào sẽ kích hoạt lỗi (ràng buộc), viết input cụ thể (viết input), và sửa những lần thử thất bại (sửa). Ở mỗi vai trò, chúng tôi thay LLM bằng một đối chứng tất định, tức là code làm cùng việc đó mà không dùng LLM. Một PoV chỉ được tính nếu nó kích hoạt lỗi trên bản có lỗ hổng và thất bại trên bản đã vá.",
  },
  notice: {
    en: "Results will be added here with the final paper.",
    vi: "Kết quả sẽ được bổ sung tại đây cùng với bản cuối của bài báo.",
  },
  // From the conference site, read on 2026-12-22.
  conference: {
    label: { en: "Venue", vi: "Nơi công bố" },
    name: "The 26th International Conference on Autonomous Agents and Multiagent Systems",
    about: {
      en: "The flagship conference of IFAAMAS, the international foundation for research on agents and multiagent systems. Findings is an additional publication category next to the main volume. Its papers are full-length, peer-reviewed, archival and citable.",
      vi: "Hội nghị chủ lực của IFAAMAS, tổ chức quốc tế về nghiên cứu agent và hệ đa agent. Findings là hạng mục xuất bản bổ sung bên cạnh tuyển tập chính. Các bài trong đó là bài đầy đủ, có bình duyệt, được lưu trữ chính thức và trích dẫn được.",
    },
    facts: [
      { label: { en: "Dates", vi: "Thời gian" }, value: { en: "3 to 7 May 2027", vi: "3 đến 7/5/2027" } },
      {
        label: { en: "Place", vi: "Địa điểm" },
        value: { en: "JW Marriott Hotel, Hanoi, Vietnam", vi: "Khách sạn JW Marriott, Hà Nội" },
      },
      {
        // CORE ranks the conference; this is not a rank for Findings.
        label: { en: "Conference rank", vi: "Xếp hạng hội nghị" },
        value: { en: "A (ICORE2026)", vi: "A (ICORE2026)" },
        href: "https://portal.core.edu.au/conf-ranks/922/",
      },
    ],
    link: {
      label: { en: "Conference site", vi: "Trang của hội nghị" },
      href: "https://warwick.ac.uk/fac/sci/dcs/aamas2027/",
    },
  },
  cards: [
    {
      label: { en: "Defect classes", vi: "Loại lỗi" },
      value: {
        en: "Prototype pollution and path traversal",
        vi: "Prototype pollution và path traversal",
      },
    },
    {
      label: { en: "Three LLM roles", vi: "Ba vai trò của LLM" },
      value: {
        en: "Constraint, input writing, repair",
        vi: "Ràng buộc, viết input, sửa sau thất bại",
      },
    },
    {
      label: { en: "Two oracle checks", vi: "Hai phép kiểm của oracle" },
      value: {
        en: "Triggers on the vulnerable version, fails on the patched one",
        vi: "Kích hoạt lỗi trên bản có lỗ hổng, thất bại trên bản đã vá",
      },
    },
  ],
  chapters: [
    {
      id: "problem",
      title: { en: "The problem", vi: "Vấn đề" },
      summary: {
        en: "A tool's success rate does not show how much of the success comes from the LLM.",
        vi: "Tỉ lệ thành công của một công cụ không cho biết LLM đóng góp bao nhiêu vào thành công đó.",
      },
      blocks: [
        {
          kind: "text",
          text: {
            en: "A security advisory says that some version of a package is vulnerable. Often it comes with no working proof. A proof of vulnerability (PoV) is an input that makes the defect happen in a running program. With one, a developer can confirm the report, check that the patch works and write a regression test.",
            vi: "Một advisory bảo mật cho biết một phiên bản nào đó của package có lỗ hổng, nhưng thường không kèm bằng chứng chạy được. Proof of vulnerability (PoV) là một input làm cho lỗi thực sự xảy ra khi chương trình chạy. Có PoV, lập trình viên có thể xác nhận báo cáo, kiểm tra bản vá có hiệu quả không và viết regression test.",
          },
        },
        {
          kind: "text",
          text: {
            en: "This study looks at two kinds of defect. In prototype pollution, a crafted key changes an object that all others inherit from. In path traversal, a crafted path leaves the folder it should stay in.",
            vi: "Nghiên cứu này xét hai loại lỗi. Với prototype pollution, một key được tạo có chủ đích làm thay đổi object mà mọi object khác kế thừa. Với path traversal, một đường dẫn được tạo có chủ đích thoát ra khỏi thư mục cho phép.",
          },
        },
        {
          kind: "defects",
          pollution: {
            input: { en: "A crafted key", vi: "Key được tạo có chủ đích" },
            target: { en: "The shared prototype", vi: "Prototype dùng chung" },
            effect: { en: "Every object inherits the change", vi: "Mọi object đều kế thừa thay đổi" },
          },
          traversal: {
            input: { en: "A crafted path", vi: "Đường dẫn được tạo có chủ đích" },
            folder: { en: "Allowed folder", vi: "Thư mục cho phép" },
            effect: { en: "The path leaves its folder", vi: "Đường dẫn thoát khỏi thư mục" },
          },
          caption: {
            en: "The two kinds of defect in the study. The names in the boxes are made up.",
            vi: "Hai loại lỗi trong nghiên cứu. Tên trong các ô chỉ là ví dụ.",
          },
        },
        {
          kind: "text",
          text: {
            en: "Writing a PoV by hand is slow, so newer tools ask an LLM to do it. These tools are usually compared by success rate: the share of vulnerable packages for which they produce a working PoV.",
            vi: "Viết PoV bằng tay rất tốn thời gian, nên các công cụ gần đây giao việc này cho LLM. Chúng thường được so sánh bằng tỉ lệ thành công, tức là tỉ lệ package có lỗ hổng mà công cụ tạo được PoV chạy được.",
          },
        },
        {
          kind: "text",
          text: {
            en: "That number covers the whole tool. The LLM, the code around it, the kind of defect and plain luck can all affect it. To know what the LLM adds, we have to run the same tool without it and compare.",
            vi: "Con số đó phản ánh cả công cụ. LLM, phần code xung quanh, loại lỗi và cả may rủi đều có thể ảnh hưởng đến nó. Muốn biết LLM đóng góp gì, ta phải chạy chính công cụ đó khi không có LLM rồi so sánh.",
          },
        },
        {
          kind: "sources",
          parts: [
            { en: "The LLM", vi: "LLM" },
            { en: "The code around it", vi: "Phần code xung quanh" },
            { en: "The kind of defect", vi: "Loại lỗi" },
            { en: "Plain luck", vi: "May rủi" },
          ],
          total: { en: "One success rate", vi: "Một tỉ lệ thành công" },
          caption: {
            en: "Four things end up in one number. This paper asks about the first.",
            vi: "Bốn yếu tố cùng dồn vào một con số. Bài báo này hỏi về yếu tố đầu tiên.",
          },
        },
      ],
    },
    {
      id: "pipeline",
      title: { en: "The pipeline", vi: "Pipeline" },
      summary: {
        en: "DeltaPoV starts from the commit that fixed a defect and works back to an input that triggers it.",
        vi: "DeltaPoV bắt đầu từ commit đã sửa lỗi rồi lần ngược về một input kích hoạt được lỗi đó.",
      },
      blocks: [
        {
          kind: "text",
          text: {
            en: "A script runs the steps in a fixed order. The LLM does not choose what happens next, which is what lets us replace it in a role and leave the rest of the pipeline in place. Select a step to see what it does.",
            vi: "Một script chạy các bước theo thứ tự cố định. LLM không quyết định bước tiếp theo, nhờ vậy chúng tôi có thể thay LLM ở một vai trò mà vẫn giữ nguyên phần còn lại của pipeline. Chọn một bước để xem bước đó làm gì.",
          },
        },
        {
          kind: "pipeline",
          steps: {
            input: {
              label: { en: "Input", vi: "Đầu vào" },
              text: {
                en: "Three things go in: the fix commit (the change that repaired the defect), the vulnerable package version, and the CWE, a standard code for the type of defect. The text of the advisory is not used.",
                vi: "Có ba thứ được đưa vào: fix commit (thay đổi đã sửa lỗi), phiên bản package có lỗ hổng, và CWE, mã chuẩn cho loại lỗi. Nội dung của advisory không được dùng.",
              },
            },
            plan: {
              label: { en: "PLAN", vi: "PLAN" },
              text: {
                en: "Read the patch and decide which inputs to try. A fix usually adds a check, and the inputs that the check blocks are the ones that should trigger the defect before the fix.",
                vi: "Đọc bản vá và quyết định nên thử những input nào. Một bản sửa thường thêm một phép kiểm tra, và những input bị phép kiểm tra đó chặn chính là những input có thể kích hoạt lỗi ở bản trước khi sửa.",
              },
            },
            implement: {
              label: { en: "IMPLEMENT", vi: "IMPLEMENT" },
              text: {
                en: "Build the generator that produces concrete inputs for the package.",
                vi: "Dựng generator để tạo ra các input cụ thể cho package.",
              },
            },
            execute: {
              label: { en: "EXECUTE", vi: "EXECUTE" },
              text: {
                en: "Run the input in a sandbox, on both the vulnerable and the patched version.",
                vi: "Chạy input trong sandbox, trên cả bản có lỗ hổng lẫn bản đã vá.",
              },
            },
            oracle: {
              label: { en: "Oracle", vi: "Oracle" },
              text: {
                en: "Decide whether the input is a real proof. It must trigger the defect on the vulnerable version and fail to do so on the patched one. If either check fails, the pipeline moves to REFLECT.",
                vi: "Quyết định input có phải là bằng chứng thật hay không. Input phải kích hoạt được lỗi trên bản có lỗ hổng và không kích hoạt được trên bản đã vá. Nếu một trong hai phép kiểm không đạt, pipeline chuyển sang REFLECT.",
              },
            },
            confirmed: {
              label: { en: "Confirmed PoV", vi: "PoV được xác nhận" },
              text: {
                en: "The input passed both checks, so it counts as a proof and the loop stops.",
                vi: "Input đã qua cả hai phép kiểm, nên được tính là bằng chứng và vòng lặp dừng lại.",
              },
            },
            reflect: {
              label: { en: "REFLECT", vi: "REFLECT" },
              text: {
                en: "After a failure, pick another input or change how the package is called. Then retry from IMPLEMENT.",
                vi: "Sau khi thất bại, chọn input khác hoặc đổi cách gọi package, rồi thử lại từ IMPLEMENT.",
              },
            },
          },
        },
      ],
    },
    {
      id: "roles",
      title: {
        en: "Three LLM roles and their controls",
        vi: "Ba vai trò của LLM và phần đối chứng",
      },
      summary: {
        en: "For each job the LLM does, we wrote plain code that does the same job.",
        vi: "Với mỗi việc LLM làm, chúng tôi viết một đoạn code thường làm đúng việc đó.",
      },
      blocks: [
        {
          kind: "text",
          text: {
            en: "The plain code is the control. It never calls an LLM, and it gives the same output every time it runs on the same package.",
            vi: "Phần code thường đóng vai trò đối chứng. Nó không gọi LLM, và luôn cho cùng một kết quả mỗi khi chạy trên cùng một package.",
          },
        },
        {
          kind: "swap",
          llm: { en: "With the LLM", vi: "Dùng LLM" },
          code: { en: "Plain code", vi: "Code thường" },
          roles: [
            {
              name: { en: "Constraint", vi: "Ràng buộc" },
              job: {
                en: "Which inputs should trigger the defect",
                vi: "Những input nào có thể kích hoạt lỗi",
              },
              llm: {
                en: "Reads the source, writes the call and a generator",
                vi: "Đọc mã nguồn, viết lời gọi và generator",
              },
              code: {
                en: "A rule mined from the patch, or none",
                vi: "Quy tắc rút ra từ bản vá, hoặc không dùng quy tắc",
              },
            },
            {
              name: { en: "Input writing", vi: "Viết input" },
              job: { en: "The concrete input to run", vi: "Input cụ thể để chạy" },
              llm: { en: "Writes the input", vi: "Tự viết ra input" },
              code: { en: "A generator with a fixed seed", vi: "Generator với seed cố định" },
            },
            {
              name: { en: "Repair", vi: "Sửa" },
              job: { en: "What to change after a failure", vi: "Cần đổi gì sau khi thất bại" },
              llm: {
                en: "Proposes new inputs or a new call",
                vi: "Đề xuất input mới hoặc lời gọi mới",
              },
              code: {
                en: "Tries the available options in turn",
                vi: "Thử lần lượt các lựa chọn có sẵn",
              },
            },
          ],
          caption: {
            en: "Each role has two versions, and the experiments swap one for the other.",
            vi: "Mỗi vai trò có hai phiên bản, và các thí nghiệm đổi phiên bản này lấy phiên bản kia.",
          },
        },
      ],
    },
    {
      id: "method",
      title: { en: "How we test", vi: "Cách kiểm chứng" },
      summary: {
        en: "A proof has to work on the vulnerable version and stop working on the patched one.",
        vi: "Bằng chứng phải chạy được trên bản có lỗ hổng và không còn tác dụng trên bản đã vá.",
      },
      blocks: [
        {
          kind: "text",
          text: {
            en: "The oracle runs every candidate on both versions, each time in a fresh container with no network. The two checks rule out different mistakes:",
            vi: "Oracle chạy mỗi ứng viên trên cả hai phiên bản, mỗi lần trong một container mới và không có mạng. Hai phép kiểm loại trừ hai kiểu nhầm lẫn khác nhau:",
          },
        },
        {
          kind: "list",
          items: [
            {
              en: "It must trigger the defect on the vulnerable version. This rejects inputs that only affected our own test code.",
              vi: "Ứng viên phải kích hoạt được lỗi trên bản có lỗ hổng. Điều này loại những input chỉ tác động đến code kiểm thử của chính chúng tôi.",
            },
            {
              en: "It must fail on the patched version. This rejects inputs that work on any version and so say nothing about the defect.",
              vi: "Ứng viên phải thất bại trên bản đã vá. Điều này loại những input có tác dụng trên mọi phiên bản, tức là không nói lên điều gì về lỗi đang xét.",
            },
          ],
        },
        {
          kind: "verdicts",
          head: [
            { en: "Vulnerable version", vi: "Bản có lỗ hổng" },
            { en: "Patched version", vi: "Bản đã vá" },
            { en: "Verdict", vi: "Kết luận" },
          ],
          rows: [
            {
              vulnerable: "triggers",
              patched: "silent",
              proof: true,
              verdict: { en: "Counts as a proof", vi: "Được tính là bằng chứng" },
              why: { en: "The patch stops it.", vi: "Bản vá chặn được input này." },
            },
            {
              vulnerable: "triggers",
              patched: "triggers",
              verdict: { en: "Rejected: works anywhere", vi: "Loại: bản nào cũng chạy" },
              why: { en: "It says nothing about the defect.", vi: "Không nói lên điều gì về lỗi." },
            },
            {
              vulnerable: "silent",
              patched: "any",
              verdict: { en: "Rejected: no defect", vi: "Loại: không có lỗi" },
              why: { en: "The package was not affected.", vi: "Package không bị ảnh hưởng." },
            },
          ],
          caption: {
            en: "Only one combination of outcomes counts.",
            vi: "Chỉ một tổ hợp kết quả được chấp nhận.",
          },
        },
        {
          kind: "text",
          text: {
            en: "Each experiment swaps the LLM for plain code in a role. The oracle, the seed and the time budget stay the same.",
            vi: "Mỗi thí nghiệm thay LLM bằng code thường ở một vai trò. Oracle, seed và giới hạn thời gian được giữ nguyên.",
          },
        },
        {
          kind: "text",
          text: {
            en: "The constraint experiment is an exception. There the LLM also writes the call to the package and the generator, so the experiment measures the constraint, the call and the generator together.",
            vi: "Thí nghiệm về ràng buộc là một ngoại lệ. Ở đó LLM còn viết cả lời gọi đến package và generator, nên thí nghiệm đo chung cả ba thứ: ràng buộc, lời gọi và generator.",
          },
        },
      ],
    },
    {
      id: "data",
      title: { en: "The data", vi: "Dữ liệu" },
      summary: {
        en: "The advisories come from SecBench.js, a public benchmark of npm vulnerabilities.",
        vi: "Các advisory lấy từ SecBench.js, một benchmark công khai về lỗ hổng npm.",
      },
      blocks: [
        {
          kind: "text",
          text: {
            en: "We built the pipeline on one set of advisories and froze it. Only then did we run the held-out set, to see whether the results carry over to packages the pipeline had not seen.",
            vi: "Chúng tôi xây dựng pipeline trên một tập advisory rồi đóng băng nó. Sau đó mới chạy tập held-out, để xem kết quả có còn đúng với những package mà pipeline chưa từng gặp hay không.",
          },
        },
        {
          kind: "shares",
          bars: [
            {
              title: { en: "141 advisories in the benchmark", vi: "141 advisory trong benchmark" },
              parts: [
                {
                  label: { en: "Development set", vi: "Tập phát triển" },
                  note: { en: "Used to build the pipeline", vi: "Dùng để xây dựng pipeline" },
                  value: 61,
                  tone: "strong",
                },
                {
                  label: { en: "Held-out set", vi: "Tập held-out" },
                  note: {
                    en: "Prototype pollution, run after the freeze",
                    vi: "Prototype pollution, chạy sau khi đóng băng",
                  },
                  value: 21,
                  tone: "soft",
                },
                {
                  label: { en: "Command-injection set", vi: "Tập command injection" },
                  note: {
                    en: "A separate set, not covered on this page",
                    vi: "Một tập riêng, trang này không trình bày",
                  },
                  value: 22,
                  tone: "plain",
                },
                {
                  label: { en: "Left out", vi: "Bị loại" },
                  note: {
                    en: "Mostly a patch that is not JavaScript, a fix commit we could not fetch, a shared CVE or an unclear source",
                    vi: "Chủ yếu do bản vá không phải JavaScript, không tải được fix commit, trùng CVE hoặc nguồn gốc không rõ",
                  },
                  value: 37,
                  tone: "out",
                },
              ],
            },
            {
              title: { en: "61 advisories in the development set", vi: "61 advisory trong tập phát triển" },
              parts: [
                { label: { en: "Prototype pollution", vi: "Prototype pollution" }, value: 52, tone: "strong" },
                { label: { en: "Path traversal", vi: "Path traversal" }, value: 9, tone: "soft" },
              ],
            },
          ],
          caption: {
            en: "These are the sizes of the sets, not results.",
            vi: "Đây là kích thước các tập dữ liệu, không phải kết quả.",
          },
        },
      ],
    },
    {
      id: "limits",
      title: { en: "Scope and limits", vi: "Phạm vi và giới hạn" },
      summary: {
        en: "The study covers two kinds of defect in npm packages, tested with one pipeline.",
        vi: "Nghiên cứu xét hai loại lỗi trong các package npm, trên một pipeline duy nhất.",
      },
      blocks: [
        {
          kind: "list",
          items: [
            {
              en: "Packages: we study JavaScript libraries published on npm. Larger applications may behave differently.",
              vi: "Package: chúng tôi xét các thư viện JavaScript trên npm. Các ứng dụng lớn hơn có thể cho kết quả khác.",
            },
            {
              en: "Defects: we study only prototype pollution and path traversal. Both can be triggered from a short list of inputs, so the study does not cover defects whose trigger has to be constructed.",
              vi: "Loại lỗi: chúng tôi chỉ xét prototype pollution và path traversal. Cả hai đều có thể bị kích hoạt từ một danh sách input ngắn, nên nghiên cứu không bao quát những lỗi mà input kích hoạt phải được dựng riêng.",
            },
            {
              en: "Default calls: every run starts from a default way to call the package. We set these by hand, with help from an LLM, before the runs.",
              vi: "Lời gọi mặc định: mọi lần chạy đều bắt đầu từ một cách gọi package mặc định. Chúng tôi đặt các lời gọi này bằng tay, có LLM hỗ trợ, trước khi chạy thí nghiệm.",
            },
            {
              en: "Agents: there is one LLM in one pipeline, so we make no claim about how several agents work together.",
              vi: "Agent: chỉ có một LLM trong một pipeline, nên chúng tôi không đưa ra kết luận nào về việc nhiều agent phối hợp với nhau.",
            },
          ],
        },
      ],
    },
    {
      id: "cite",
      title: { en: "How to cite", vi: "Cách trích dẫn" },
      summary: {
        en: "This entry has no DOI or page numbers yet.",
        vi: "Mục trích dẫn này chưa có DOI và số trang.",
      },
      blocks: [
        {
          kind: "citation",
          bibtex: `@inproceedings{tran2027measuring,
  title     = {Measuring What the {LLM} Adds in an Agentic Pipeline for Proof-of-Vulnerability Generation},
  author    = {Tran, Tu Quang and Phan, The Duy},
  booktitle = {Findings of AAMAS 2027},
  year      = {2027},
  note      = {To appear}
}`,
        },
      ],
    },
  ],
};
