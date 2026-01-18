import base64
import json
import pathlib
import sys

def save_solders(data: bytes, url: str) -> None:
    from solders.keypair import Keypair
    from solders.pubkey import Pubkey
    from solders.instruction import Instruction, AccountMeta
    from solders.system_program import ID as SYS_PROGRAM_ID
    from solders.sysvar import RENT
    from solders.hash import Hash
    from solders.transaction import Transaction
    import urllib.request
    def rpc(method: str, params: list) -> dict:
        body = json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode()
        req = urllib.request.Request(url, data=body, headers={'Content-Type':'application/json'})
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode())
    kp_path = pathlib.Path('/Users/ray/.config/solana/id.json')
    sec = bytes(json.loads(kp_path.read_text()))
    payer = Keypair.from_bytes(sec)
    try:
        rpc('requestAirdrop', [str(payer.pubkey()), 1_000_000_000])
    except Exception:
        pass
    prog_kp_path = pathlib.Path('../../target/deploy/pxsol_ss-keypair.json')
    prog_sec = bytes(json.loads(prog_kp_path.read_text()))
    program_id = Keypair.from_bytes(prog_sec).pubkey()
    pda, _ = Pubkey.find_program_address([bytes(payer.pubkey())], program_id)
    bh = rpc('getLatestBlockhash', [{"commitment":"finalized"}])['result']['value']['blockhash']
    h = Hash.from_string(bh)
    ix = Instruction(
        program_id,
        data,
        [
            AccountMeta(payer.pubkey(), True, True),
            AccountMeta(pda, False, True),
            AccountMeta(Pubkey.from_string(str(SYS_PROGRAM_ID)), False, False),
            AccountMeta(Pubkey.from_string(str(RENT)), False, False),
        ],
    )
    tx = Transaction.new_signed_with_payer([ix], payer.pubkey(), [payer], h)
    resp = rpc('sendTransaction', [base64.b64encode(bytes(tx)).decode(), {"skipPreflight":True,"encoding":"base64"}])
    if 'error' in resp:
        raise RuntimeError(resp['error'])
    sig = resp['result']
    r = rpc('getTransaction', [sig, {"commitment":"confirmed"}])
    res = r.get('result')
    if not res:
        print(sig)
        return
    m = res.get('meta',{})
    if m and 'logMessages' in m and m['logMessages']:
        for e in m['logMessages']:
            print(e)

if __name__ == '__main__':
    data = b'I am started to learning Solana'
    url = 'https://api.devnet.solana.com'
    save_solders(data, url)