import type { PaperDetail } from "./types";

/**
 * No results here before the final paper (camera-ready, 2027-01-25): no counts
 * of confirmed advisories, no comparison with other tools, no sentence that
 * states the finding. When they are ready, add a chapter and drop `notice`.
 */
export const aamas2027Findings: PaperDetail = {
  status: { en: "To appear", vi: "Sắp xuất bản" },
  description:
    "How much does the LLM add when an AI pipeline proves that a vulnerability is real? The question, the DeltaPoV pipeline and the test method, in plain words.",
  summary: {
    en: "Some AI tools can write a working proof that a known vulnerability is real. They combine an LLM with ordinary code, so their success does not tell us which part did the work. We built such a pipeline, DeltaPoV, and replaced the LLM with plain code in each of its roles to measure what the LLM adds.",
    vi: "Một số công cụ AI có thể tự viết bằng chứng cho thấy một lỗ hổng đã biết là có thật. Chúng kết hợp LLM với code thông thường, nên tỉ lệ thành công không cho biết phần nào đã làm nên kết quả. Chúng tôi xây dựng một pipeline như vậy, tên là DeltaPoV, rồi thay LLM bằng code thường ở từng vai trò để đo xem LLM đóng góp bao nhiêu.",
  },
  notice: {
    en: "Results will be added here with the final paper.",
    vi: "Kết quả sẽ được bổ sung tại đây cùng với bản cuối của bài báo.",
  },
  cards: [
    {
      label: { en: "Venue", vi: "Nơi công bố" },
      value: { en: "Findings of AAMAS 2027", vi: "Findings of AAMAS 2027" },
    },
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
          kind: "table",
          head: [
            { en: "Role", vi: "Vai trò" },
            { en: "With the LLM", vi: "Dùng LLM" },
            { en: "Plain code", vi: "Code thường" },
          ],
          rows: [
            [
              {
                en: "Constraint: which inputs should trigger the defect",
                vi: "Ràng buộc: những input nào có thể kích hoạt lỗi",
              },
              {
                en: "Reads the source, writes the call and a generator",
                vi: "Đọc mã nguồn, viết lời gọi và generator",
              },
              {
                en: "A rule mined from the patch, or none",
                vi: "Quy tắc rút ra từ bản vá, hoặc không dùng quy tắc",
              },
            ],
            [
              { en: "Input writing: the concrete input", vi: "Viết input: input cụ thể để chạy" },
              { en: "Writes the input", vi: "Viết input" },
              { en: "A generator with a fixed seed", vi: "Generator với seed cố định" },
            ],
            [
              {
                en: "Repair: what to change after a failure",
                vi: "Sửa: cần đổi gì sau khi thất bại",
              },
              {
                en: "Proposes new inputs or a new call",
                vi: "Đề xuất input mới hoặc lời gọi mới",
              },
              {
                en: "Tries the available options in turn",
                vi: "Thử lần lượt các lựa chọn có sẵn",
              },
            ],
          ],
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
              en: "Defects: we study prototype pollution, where a crafted key changes an object that all others inherit from, and path traversal, where a crafted path leaves its folder. Both can be triggered from a short list of inputs, so the study does not cover defects whose trigger has to be constructed.",
              vi: "Loại lỗi: chúng tôi xét prototype pollution, khi một key được tạo có chủ đích làm thay đổi object mà mọi object khác kế thừa, và path traversal, khi một đường dẫn được tạo có chủ đích thoát ra khỏi thư mục cho phép. Cả hai đều có thể bị kích hoạt từ một danh sách input ngắn, nên nghiên cứu không bao quát những lỗi mà input kích hoạt phải được dựng riêng.",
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
        en: "The paper is to appear, so this entry has no DOI or page numbers yet.",
        vi: "Bài báo sắp xuất bản, nên mục trích dẫn này chưa có DOI và số trang.",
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
