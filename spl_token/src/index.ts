import { createMint, getOrCreateAssociatedTokenAccount,mintTo, getAccount } from "@solana/spl-token";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from 'url';

// 1. 获取当前文件 (index.ts) 的绝对路径
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


// --- 新增：导入 Metaplex 相关库 ---
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { createMetadataAccountV3 } from "@metaplex-foundation/mpl-token-metadata";
import { publicKey as umiPublicKey, createSignerFromKeypair, signerIdentity } from "@metaplex-foundation/umi";


function getPayer(connection: Connection): Keypair {
  // 方式 1. use local wallet
  const walletPath = join(__dirname, '..', 'my-dev-wallet.json');
  const walletData = JSON.parse(readFileSync(walletPath, 'utf-8'));
  const payer = Keypair.fromSecretKey(new Uint8Array(walletData));

  // 方式 2. create wallet
  //生成一个全新的钱包密钥对
  // const payer = Keypair.generate();
  // console.log("Payer Public Key:", payer.publicKey.toBase58());

  //请求空投 (给钱包充钱，否则后面会报错)
  // const airdropSignature = await connection.requestAirdrop(
  //   payer.publicKey,
  //   2 * LAMPORTS_PER_SOL // 申请 2 个测试 SOL
  // );
  return payer;
}

function getMint(connection: Connection, payer: Keypair) {
  const mint = createMint(
    connection,
    payer,          // 这里传整个 Keypair 
    payer.publicKey, // 这里传公钥，作为印钞权限人
    null,           // 这里传 null，表示不需要冻结权限
    6               // 精度
  );
  
  return mint;
}

function getTokenAccount(connection: Connection, payer: Keypair, mint: PublicKey) {
  const tokenAccount = getOrCreateAssociatedTokenAccount(
    connection,     // 连接对象
    payer,          // 付费人（用于支付创建账户的租金）
    mint,           // 我们刚刚创建的代币 Mint 地址
    payer.publicKey // 这个“小抽屉”归谁所有？（通常也是你自己）
  );
  return tokenAccount;
}


async function updateMetadata(connection: Connection, mint: PublicKey, payer: Keypair)  {
  const umi = createUmi(connection.rpcEndpoint);
  const umiKeypair = umi.eddsa.createKeypairFromSecretKey(payer.secretKey);
  const signer = createSignerFromKeypair(umi, umiKeypair);
  umi.use(signerIdentity(signer));

  try {
    const tx = createMetadataAccountV3(umi, {
      mint: umiPublicKey(mint.toBase58()),
      mintAuthority: signer,
      data: {
        name: "老登",  // 代币名称
        symbol: "OLD",            // 代币缩写,
        uri: "https://open-ai-blog.oss-cn-nanjing.aliyuncs.com/img/202403180909475.jpg", 
        sellerFeeBasisPoints: 0,
        creators: null,
        collection: null,
        uses: null,
      },
      isMutable: true, // 允许以后修改元数据
      collectionDetails: null,
    });

    const result = await tx.sendAndConfirm(umi);
    console.log("✅ 元数据绑定成功！签名:", result.signature.toString());
    console.log(`🔍 请前往查看: https://explorer.solana.com/address/${mint.toBase58()}?cluster=devnet`);
  } catch (e) {
    console.error("❌ 元数据绑定失败:", e);
  }
}

async function main() {
  // 1. 连接到 Solana 的开发网 (Devnet)
  const connection = new Connection("https://api.devnet.solana.com", "confirmed");
  var payer = getPayer(connection);
  console.log("Payer Public Key:", payer.publicKey.toBase58());
  var mint = await getMint(connection, payer);
  console.log("成功创建代币！地址是:", mint.toBase58());
  var tokenAccount = await getTokenAccount(connection, payer, mint);
  console.log("代币账户ATA地址:", tokenAccount.address.toBase58());
  // 铸造代币
  await mintTo(
  connection,      // 网络连接
  payer,           // 支付手续费的人
  mint,            // 代币的 Mint 地址 (HctK...)
  tokenAccount.address,      // 接收代币的账户 (37rL...)
  payer.publicKey, // 铸造权限人 (Mint Authority)
  100 * 10**6      // 数量 (如果你设置的 decimals 是 6，这就是 100 个)
  );

  console.log("🚀 正在绑定元数据...");
  updateMetadata(connection, mint, payer);
  // 获取代币账户的最新快照
  const tokenAccountInfo = await getAccount(
    connection,
    tokenAccount.address //这是你的 ATA 地址
  );
  console.log("当前代币余额:", tokenAccountInfo.amount.toString());  
}

main();